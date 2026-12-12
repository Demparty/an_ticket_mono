import { Injectable, Logger } from '@nestjs/common';
import type { Payment } from '../../generated/prisma/client.js';
import { Prisma } from '../../generated/prisma/client.js';
import { TicketEmailService } from '../../email/ticket-email.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { requireOnlineSales } from '../../platform/online-sales.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';
import { CallbackLookups } from '../callback-lookups.js';
import { VerifyMn } from '../verify-mn.js';

// Invoice creation and a callback can arrive in either order; one invoice must not be in both tables.
async function lockInvoice(tx: Prisma.TransactionClient, invoiceId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('payment-invoice'), hashtext(${invoiceId}))`;
}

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
  private readonly callbackLookups = new CallbackLookups();

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly verifyMn: VerifyMn,
    private readonly ticketEmail: TicketEmailService,
  ) {}

  /**
   * The order's invoice: created once with the order id as Idempotency-Key, so a retry or a parallel request
   * gets the same one from Verify.MN, and the stored row from then on. Only a reserved order whose hold runs.
   */
  async invoiceForToken(token: string, buyerId: string) {
    requireOnlineSales();
    const order = await this.orders.findByToken(token, buyerId);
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
        await this.prisma.$transaction(async (tx) => {
          await lockInvoice(tx, invoice.invoiceId);
          if (
            await tx.orphanPayment.findUnique({
              where: { invoiceId: invoice.invoiceId },
            })
          )
            throw new Problem(409, 'order_not_payable');
          return tx.payment.create({
            data: {
              orderId: order.id,
              invoiceId: invoice.invoiceId,
              amount: order.amount,
              qrText: invoice.qrText,
              qrImage: invoice.qrImage,
              urls: invoice.urls,
              invoiceExpiresAt: invoice.expiresAt,
            },
          });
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
   * Verify.MN confirms the signed callback's invoice, never its query values. Only a stored invoice
   * can sell the order; an unmatched one goes to reconciliation (D-43).
   */
  async confirmCallback(orderId: string, invoiceId: string, signature: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { invoiceId },
      select: { id: true, orderId: true, status: true },
    });
    if (payment) {
      if (payment.orderId !== orderId) throw new Problem(404, 'not_found');
      if (payment.status !== 'pending') {
        await this.sendTicketEmailIfMissing(payment.orderId);
        return;
      }
    } else {
      const orphan = await this.prisma.orphanPayment.findUnique({
        where: { invoiceId },
        select: { orderId: true },
      });
      if (orphan) {
        if (orphan.orderId !== orderId) throw new Problem(404, 'not_found');
        return;
      }
      if (
        !(await this.prisma.order.findUnique({
          where: { id: orderId },
          select: { id: true },
        }))
      )
        throw new Problem(404, 'not_found');
    }
    const remote = await this.callbackLookups.read(signature, () =>
      this.verifyMn.getInvoice(invoiceId),
    );
    // Signed PAID but still OPEN there: their lag; 502 makes Verify.MN retry (the job may expire the order
    // meanwhile; the retry still sells it if it fits, D-26).
    if (remote.status === 'OPEN')
      throw new Problem(502, 'upstream_unavailable');
    if (remote.status !== 'PAID' || !remote.paidAt) return;
    const paymentId =
      payment?.id ??
      (await this.registerOrphan({
        orderId,
        invoiceId,
        paidAmount: remote.amount,
        paidAt: remote.paidAt,
      }));
    if (paymentId)
      await this.recordPaid(paymentId, remote.amount, remote.paidAt);
  }

  private async registerOrphan(receipt: {
    orderId: string;
    invoiceId: string;
    paidAmount: number;
    paidAt: Date;
  }) {
    const { invoiceId, orderId } = receipt;
    const result = await this.prisma.$transaction(async (tx) => {
      await lockInvoice(tx, invoiceId);
      const payment = await tx.payment.findUnique({
        where: { invoiceId },
        select: { id: true, orderId: true },
      });
      if (payment) {
        if (payment.orderId !== orderId) throw new Problem(404, 'not_found');
        return { paymentId: payment.id };
      }
      const orphan = await tx.orphanPayment.findUnique({
        where: { invoiceId },
        select: { orderId: true },
      });
      if (orphan) {
        if (orphan.orderId !== orderId) throw new Problem(404, 'not_found');
        return {};
      }
      const stored = await tx.orphanPayment.create({
        data: receipt,
        select: { id: true },
      });
      return { orphanId: stored.id };
    });
    if (result.orphanId)
      this.logger.error(
        `reconciliation_needed: orphan payment ${result.orphanId} for order ${orderId}`,
      );
    return result.paymentId;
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
    const orderId = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: 'pending' },
        data: { status: 'mismatch', paidAmount, paidAt },
      });
      if (claimed.count === 0) return null;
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
        return payment.orderId;
      }
      this.logger.error(
        `reconciliation_needed: payment ${paymentId} for order ${payment.orderId}`,
      );
      return null;
    });
    if (orderId) await this.sendTicketEmail(orderId);
  }

  private async sendTicketEmail(orderId: string) {
    try {
      await this.ticketEmail.sendOrderTickets(orderId);
    } catch (error) {
      // Payment is already confirmed; email can be retried by a later paid-path call.
      this.logger.warn(`Ticket email failed for order ${orderId}`, error);
    }
  }

  private async sendTicketEmailIfMissing(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { status: true, ticketEmailSentAt: true },
    });
    if (!order || order.status !== 'paid' || order.ticketEmailSentAt) return;
    await this.sendTicketEmail(orderId);
  }
}
