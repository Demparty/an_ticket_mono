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

  /**
   * A signed callback (D-28): the stored invoice must match, and Verify.MN is asked again; the callback's own
   * status and amount are never trusted. Only PAID is recorded.
   */
  async confirmCallback(orderId: string, invoiceId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { orderId },
      select: { id: true, invoiceId: true, status: true },
    });
    if (!payment) throw new Problem(404, 'not_found');
    if (payment.invoiceId !== invoiceId) {
      // A second invoice dropped by invoiceForToken was paid: signed money must not vanish in Verify.MN's retries.
      this.logger.error(
        `reconciliation_needed: order ${orderId} paid invoice ${invoiceId}, not its ${payment.invoiceId}`,
      );
      return;
    }
    if (payment.status !== 'pending') return;
    const remote = await this.verifyMn.getInvoice(invoiceId);
    // Signed PAID but still OPEN there: their lag; 502 makes Verify.MN retry (the job may expire the order
    // meanwhile; the retry still sells it if it fits, D-26).
    if (remote.status === 'OPEN')
      throw new Problem(502, 'upstream_unavailable');
    if (remote.status !== 'PAID' || !remote.paidAt) return;
    await this.recordPaid(payment.id, remote.amount, remote.paidAt);
  }

  /**
   * A lapsed hold, settled with Verify.MN (D-28): a pending invoice is asked once; PAID is recorded (and may
   * still sell the order, D-26); anything else, or no invoice, expires the order. A Verify.MN failure throws
   * and leaves the order reserved for the next run.
   */
  async settleLapsedHold(orderId: string, now: Date) {
    const payment = await this.prisma.payment.findUnique({
      where: { orderId },
      select: { id: true, invoiceId: true, status: true },
    });
    if (payment?.status === 'pending') {
      const remote = await this.verifyMn.getInvoice(payment.invoiceId);
      if (remote.status === 'PAID' && remote.paidAt)
        await this.recordPaid(payment.id, remote.amount, remote.paidAt);
    }
    // No-op when recordPaid sold it.
    await this.orders.expire(orderId, now);
  }

  /**
   * Records money Verify.MN confirmed, once: the guarded update claims the pending row, so a duplicate or
   * parallel confirmation waits on it and then finds nothing to do. Claimed as mismatch, it becomes paid only
   * when the amount matches and the order can be sold (§7, D-26); otherwise it waits for reconciliation (D-24).
   * Locks the payment row, then the EVENT: every writer of both keeps that order, or deadlocks.
   */
  private async recordPaid(
    paymentId: string,
    paidAmount: number,
    paidAt: Date,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: 'pending' },
        data: { status: 'mismatch', paidAmount, paidAt },
      });
      if (claimed.count === 0) return;
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: { orderId: true, amount: true },
      });
      if (
        paidAmount === payment.amount &&
        (await this.orders.markPaid(tx, payment.orderId))
      ) {
        await tx.payment.update({
          where: { id: paymentId },
          data: { status: 'paid' },
        });
        return;
      }
      this.logger.error(
        `reconciliation_needed: payment ${paymentId} for order ${payment.orderId}`,
      );
    });
  }
}
