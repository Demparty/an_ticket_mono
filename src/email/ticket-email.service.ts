import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../platform/database/prisma.service.js';
import { ulaanbaatarIso } from '../platform/time/ulaanbaatar.js';
import { TicketLinks } from '../tickets/ticket-links.js';
import { ticketNumber } from '../tickets/ticket-number.js';
import { Smtp2Go } from './smtp2go.js';

interface TicketRow {
  id: string;
  number: number;
  attendeeName: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

@Injectable()
export class TicketEmailService {
  private readonly logger = new Logger(TicketEmailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly smtp: Smtp2Go,
    private readonly links: TicketLinks,
  ) {}

  /** Sends ticket links once per order after payment is confirmed. Safe to call repeatedly. */
  async sendOrderTickets(orderId: string): Promise<void> {
    if (!this.smtp.enabled()) return;
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { event: true, tickets: { orderBy: { number: 'asc' } } },
    });
    if (!order || order.status !== 'paid' || order.tickets.length === 0) return;
    if (order.ticketEmailSentAt) return;

    const message = this.message(order, order.tickets);
    await this.smtp.send({ to: order.email, ...message });
    await this.prisma.order.updateMany({
      where: { id: orderId, ticketEmailSentAt: null },
      data: { ticketEmailSentAt: new Date() },
    });
    this.logger.log(`Ticket email sent for order ${orderId}`);
  }

  private message(
    order: {
      id: string;
      firstName: string;
      lastName: string;
      event: { name: string; startsAt: Date; location: string | null };
    },
    tickets: TicketRow[],
  ) {
    const subject = `Таны тасалбар бэлэн боллоо - ${order.event.name}`;
    const lines = tickets.map((ticket) => {
      const name = ticket.attendeeName ? ` (${ticket.attendeeName})` : '';
      return `#${ticketNumber(ticket.number)}${name}: ${this.links.qrText(ticket.id)}`;
    });
    const startsAt = ulaanbaatarIso(order.event.startsAt);
    const location = order.event.location
      ? `\nБайршил: ${order.event.location}`
      : '';
    const textBody = [
      `Сайн байна уу, ${order.lastName} ${order.firstName}.`,
      '',
      `Таны "${order.event.name}" арга хэмжээний төлбөр баталгаажлаа.`,
      `Эхлэх цаг: ${startsAt}${location}`,
      '',
      'Тасалбарын холбоосууд:',
      ...lines,
      '',
      'Тасалбар бүрийн холбоосыг тухайн оролцогчид дамжуулна уу. Нэвтрэхдээ QR кодыг уншуулна.',
    ].join('\n');

    const items = tickets
      .map((ticket) => {
        const name = ticket.attendeeName
          ? ` <span style="color:#666">(${escapeHtml(ticket.attendeeName)})</span>`
          : '';
        const url = this.links.qrText(ticket.id);
        const safe = escapeHtml(url);
        return `<li><strong>#${ticketNumber(ticket.number)}</strong>${name}<br><a href="${safe}">${safe}</a></li>`;
      })
      .join('');
    const htmlBody = `
      <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111">
        <p>Сайн байна уу, ${escapeHtml(order.lastName)} ${escapeHtml(order.firstName)}.</p>
        <p>Таны <strong>${escapeHtml(order.event.name)}</strong> арга хэмжээний төлбөр баталгаажлаа.</p>
        <p>Эхлэх цаг: ${escapeHtml(startsAt)}${order.event.location ? `<br>Байршил: ${escapeHtml(order.event.location)}` : ''}</p>
        <p>Тасалбарын холбоосууд:</p>
        <ol>${items}</ol>
        <p>Тасалбар бүрийн холбоосыг тухайн оролцогчид дамжуулна уу. Нэвтрэхдээ QR кодыг уншуулна.</p>
      </div>`.trim();
    return { subject, textBody, htmlBody };
  }
}
