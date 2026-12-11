import { Injectable, Logger } from '@nestjs/common';
import type { Payment } from '../../generated/prisma/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { VerifyMn } from '../verify-mn.js';

/** The invoice as the buyer's payment screen shows it. */
function paymentView(payment: Payment) {
  return {
    amount: payment.amount,
    qrText: payment.qrText,
    qrImage: payment.qrImage,
    urls: payment.urls,
    expiresAt: ulaanbaatarIso(payment.invoiceExpiresAt),
  };
}

/** QPay invoices through Verify.MN (§3, D-27). */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly verifyMn: VerifyMn,
  ) {}

  /**
   * The order's invoice: created once with the order id as Idempotency-Key, so a retry or a parallel request
   * gets the same one from Verify.MN, and the stored row from then on. Only a reserved order whose hold runs.
   */
  async invoiceForToken(token: string) {
    const order = await this.orders.findByToken(token);
    if (order.status !== 'reserved' || order.expiresAt <= new Date())
      throw new Problem(409, 'order_not_payable');
    const existing = await this.prisma.payment.findUnique({
      where: { orderId: order.id },
    });
    if (existing) return paymentView(existing);
    const invoice = await this.verifyMn.createInvoice({
      orderId: order.id,
      // The amount comes from the order row, never from the request (§2.3).
      amount: order.amount,
      description: `AN EVENT захиалга ${order.id}`,
    });
    try {
      return paymentView(
        await this.prisma.payment.create({
          data: {
            orderId: order.id,
            invoiceId: invoice.invoiceId,
            amount: order.amount,
            qrText: invoice.qrText,
            qrImage: invoice.qrImage,
            urls: invoice.urls,
            invoiceExpiresAt: invoice.expiresAt,
          },
        }),
      );
    } catch (error) {
      // A parallel request stored the same invoice first.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const stored = await this.prisma.payment.findUniqueOrThrow({
          where: { orderId: order.id },
        });
        // Verify.MN should answer one invoice per Idempotency-Key; a second one may still get paid.
        if (stored.invoiceId !== invoice.invoiceId)
          this.logger.warn(
            `Order ${order.id} got two invoices: ${stored.invoiceId} kept, ${invoice.invoiceId} dropped`,
          );
        return paymentView(stored);
      }
      throw error;
    }
  }
}
