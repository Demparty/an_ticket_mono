import ExcelJS from 'exceljs';
import type { ReportsService } from './reports.service.js';

type Report = Awaited<ReturnType<ReportsService['report']>>;
type Orders = Awaited<ReturnType<ReportsService['orders']>>['data'];
type Tickets = Awaited<ReturnType<ReportsService['tickets']>>['data'];
type Payments = Awaited<ReturnType<ReportsService['unresolvedPayments']>>;

const STATUS = {
  reserved: 'Хүлээгдэж буй',
  paid: 'Төлөгдсөн',
  expired: 'Хугацаа дууссан',
} as const;
const MONEY = '#,##0 "₮"';
const TIME = 'yyyy-mm-dd hh:mm';

/**
 * Excel stores wall time without a zone: the Ulaanbaatar time the API writes (…+08:00) goes in as that wall
 * time, so the sheet reads the same as the screen.
 */
function wallTime(iso: string | null): Date | null {
  return iso ? new Date(`${iso.slice(0, 19)}Z`) : null;
}

function sheet(
  book: ExcelJS.Workbook,
  name: string,
  columns: { header: string; width: number; numFmt?: string }[],
  rows: unknown[][],
) {
  const ws = book.addWorksheet(name, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = columns.map(({ header, width, numFmt }) => ({
    header,
    width,
    ...(numFmt && { style: { numFmt } }),
  }));
  ws.getRow(1).font = { bold: true };
  ws.addRows(rows);
}

/** The report as four sheets (D-38): the same numbers as the screen for the same filter. */
export async function reportWorkbook(
  eventName: string,
  report: Report,
  orders: Orders,
  tickets: Tickets,
  payments: Payments,
): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  const { filter, sales, current, attendance, reconciliation } = report;
  sheet(
    book,
    'Хураангуй',
    [
      { header: 'Үзүүлэлт', width: 44 },
      { header: 'Утга', width: 22 },
    ],
    [
      ['EVENT', eventName],
      ['Эхлэх огноо', filter.from ?? 'Бүх хугацаа'],
      ['Дуусах огноо', filter.to ?? 'Бүх хугацаа'],
      ['Цагийн бүс', filter.timeZone],
      ['Худалдан авалт', sales.orders],
      ['Борлуулсан тасалбар', sales.tickets],
      ['Борлуулалтын орлого, ₮', sales.revenue],
      ['Үүссэн захиалга', report.orders.orders],
      ['Захиалсан тасалбар', report.orders.tickets],
      ...(['reserved', 'paid', 'expired'] as const).map((s) => [
        `  ${STATUS[s]}: захиалга / тасалбар`,
        `${String(report.orders.byStatus[s].orders)} / ${String(report.orders.byStatus[s].tickets)}`,
      ]),
      ['Одоо: багтаамж', current.capacity],
      ['Одоо: борлуулсан', current.sold],
      ['Одоо: түр нөөц', current.held],
      ['Одоо: худалдах боломжтой', current.available],
      ['Ирц: олгосон', attendance.issued],
      ['Ирц: ирсэн', attendance.attended],
      ['Ирц: ирээгүй', attendance.notAttended],
      ['Ирц, %', attendance.rate ?? '—'],
      ['Тулгалт: төлбөр', reconciliation.payments],
      ['Тулгалт: орсон дүн, ₮', reconciliation.amount],
    ],
  );
  sheet(
    book,
    'Захиалга',
    [
      { header: 'Үүссэн', width: 18, numFmt: TIME },
      { header: 'Овог', width: 16 },
      { header: 'Нэр', width: 16 },
      { header: 'Утас', width: 12 },
      { header: 'И-мэйл', width: 28 },
      { header: 'Тасалбар', width: 10 },
      { header: 'Дүн', width: 14, numFmt: MONEY },
      { header: 'Төлөв', width: 16 },
      { header: 'Зарагдсан', width: 18, numFmt: TIME },
    ],
    orders.map((o) => [
      wallTime(o.createdAt),
      o.lastName,
      o.firstName,
      o.phone,
      o.email,
      o.quantity,
      o.amount,
      STATUS[o.status],
      wallTime(o.soldAt),
    ]),
  );
  sheet(
    book,
    'Тасалбар',
    [
      { header: 'Дугаар', width: 10 },
      { header: 'Оролцогч', width: 24 },
      { header: 'Захиалагч', width: 28 },
      { header: 'Нэвтэрсэн', width: 18, numFmt: TIME },
      { header: 'Шалгагч', width: 20 },
    ],
    tickets.map((t) => [
      t.number,
      t.attendeeName ?? '',
      `${t.order.lastName} ${t.order.firstName}`,
      wallTime(t.usedAt),
      t.checkedBy?.name ?? '',
    ]),
  );
  sheet(
    book,
    'Тулгалт',
    [
      { header: 'Төлсөн', width: 18, numFmt: TIME },
      { header: 'Нэхэмжлэх', width: 24 },
      { header: 'Нэхэмжилсэн', width: 14, numFmt: MONEY },
      { header: 'Орсон', width: 14, numFmt: MONEY },
      { header: 'Захиалагч', width: 28 },
      { header: 'Утас', width: 12 },
      { header: 'И-мэйл', width: 28 },
    ],
    payments.map((p) => [
      wallTime(p.paidAt),
      p.invoiceId,
      p.amount,
      p.paidAmount,
      `${p.order.lastName} ${p.order.firstName}`,
      p.order.phone,
      p.order.email,
    ]),
  );
  return Buffer.from(await book.xlsx.writeBuffer());
}
