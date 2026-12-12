import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { TicketEmailService } from '../../email/ticket-email.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { PrismaService } from '../../platform/database/prisma.service.js';
import { Problem } from '../../platform/problems/problem.js';
import { ulaanbaatarIso } from '../../platform/time/ulaanbaatar.js';

const RECONCILIATION = [
  'mismatch',
  'issued_manually',
  'refund_marked',
] as const;

/** Who decides a mismatch and why (D-24). */
interface Decision {
  staffId: string;
  reason: string;
}

const orderSelect = {
  id: true,
  status: true,
  quantity: true,
  amount: true,
  lastName: true,
  firstName: true,
  phone: true,
  email: true,
  event: { select: { id: true, name: true } },
} satisfies Prisma.OrderSelect;

const caseSelect = {
  id: true,
  status: true,
  invoiceId: true,
  amount: true,
  paidAmount: true,
  paidAt: true,
  resolvedAt: true,
  resolutionReason: true,
  resolvedBy: { select: { id: true, name: true } },
  order: { select: orderSelect },
} satisfies Prisma.PaymentSelect;

type CaseRow = Prisma.PaymentGetPayload<{ select: typeof caseSelect }>;

function orderView(order: CaseRow['order']) {
  return {
    id: order.id,
    status: order.status,
    quantity: order.quantity,
    amount: order.amount,
    event: order.event,
    buyer: {
      lastName: order.lastName,
      firstName: order.firstName,
      phone: order.phone,
      email: order.email,
    },
  };
}

/** A reconciliation case as the admin sees it: contacts unmasked, for the refund call (D-30). */
function caseView(row: CaseRow) {
  return {
    id: row.id,
    status: row.status,
    invoiceId: row.invoiceId,
    amount: row.amount,
    paidAmount: row.paidAmount,
    paidAt: row.paidAt && ulaanbaatarIso(row.paidAt),
    order: orderView(row.order),
    // The database keeps the three together (payment_resolution_fields).
    resolution:
      row.resolvedBy && row.resolvedAt && row.resolutionReason !== null
        ? {
            by: row.resolvedBy,
            at: ulaanbaatarIso(row.resolvedAt),
            reason: row.resolutionReason,
          }
        : null,
  };
}

/** The admin's side of payments that were not counted automatically (D-24, D-30). */
@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly ticketEmail: TicketEmailService,
  ) {}

  /** ponytail: unpaged; mismatches are rare, add paging if the list grows past a few hundred. */
  async list() {
    const [payments, orphans] = await Promise.all([
      this.prisma.payment.findMany({
        where: { status: { in: [...RECONCILIATION] } },
        select: caseSelect,
      }),
      this.prisma.orphanPayment.findMany({
        include: { order: { select: orderSelect } },
      }),
    ]);
    return [
      ...payments.map(caseView),
      ...orphans.map((row) => ({
        id: row.id,
        status: 'orphan' as const,
        invoiceId: row.invoiceId,
        amount: row.order.amount,
        paidAmount: row.paidAmount,
        paidAt: ulaanbaatarIso(row.paidAt),
        order: orderView(row.order),
        resolution: null,
      })),
    ].sort(
      (a, b) =>
        (b.paidAt ?? '').localeCompare(a.paidAt ?? '') ||
        a.id.localeCompare(b.id),
    );
  }

  /** Sells the order by hand if its seats still fit (the buyer's limit aside, D-30); else 409 sold_out. */
  async issue(paymentId: string, decision: Decision) {
    const orderId = await this.prisma.$transaction(async (tx) => {
      const orderId = await this.claimMismatch(
        tx,
        paymentId,
        'issued_manually',
        decision,
      );
      // markPaid also refuses a paid order, but a mismatch's order (1:1) is never paid.
      if (
        !(await this.orders.markPaid(tx, orderId, { checkBuyerLimit: false }))
      )
        throw new Problem(409, 'sold_out');
      return orderId;
    });
    try {
      await this.ticketEmail.sendOrderTickets(orderId);
    } catch (error) {
      this.logger.warn(`Ticket email failed for order ${orderId}`, error);
    }
    return this.get(paymentId);
  }

  /** Records a refund made outside the system; the order is left as it is. */
  async markRefunded(paymentId: string, decision: Decision) {
    await this.prisma.$transaction((tx) =>
      this.claimMismatch(tx, paymentId, 'refund_marked', decision),
    );
    return this.get(paymentId);
  }

  /**
   * Records the decision on an open mismatch, and returns the payment's order. The update is guarded on
   * `mismatch` and runs first: it locks the row, so a second admin waits and then finds it resolved (409).
   */
  private async claimMismatch(
    tx: Prisma.TransactionClient,
    paymentId: string,
    status: 'issued_manually' | 'refund_marked',
    decision: Decision,
  ) {
    const claimed = await tx.payment.updateMany({
      where: { id: paymentId, status: 'mismatch' },
      data: {
        status,
        resolvedById: decision.staffId,
        resolvedAt: new Date(),
        resolutionReason: decision.reason,
      },
    });
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { orderId: true, status: true },
    });
    // A pending payment is no reconciliation case; a paid one was settled by Verify.MN meanwhile.
    if (!payment || payment.status === 'pending')
      throw new Problem(404, 'not_found');
    if (claimed.count === 0) throw new Problem(409, 'payment_resolved');
    return payment.orderId;
  }

  private async get(paymentId: string) {
    return caseView(
      await this.prisma.payment.findUniqueOrThrow({
        where: { id: paymentId },
        select: caseSelect,
      }),
    );
  }
}
