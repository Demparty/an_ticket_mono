import { isUuid } from '../../platform/input/body.js';
import { Problem } from '../../platform/problems/problem.js';

/** openapi.yaml: invoiceId maxLength. */
const MAX_INVOICE_ID_LENGTH = 128;

/** The callback's `order` and `invoiceId`; anything else names no payment (404). */
export function parseCallbackQuery(order: unknown, invoiceId: unknown) {
  if (
    !isUuid(order) ||
    typeof invoiceId !== 'string' ||
    invoiceId.length === 0 ||
    // NUL would reach PostgreSQL as a 500; it names no invoice.
    invoiceId.includes('\u0000') ||
    invoiceId.length > MAX_INVOICE_ID_LENGTH
  )
    throw new Problem(404, 'not_found');
  return { orderId: order.toLowerCase(), invoiceId };
}
