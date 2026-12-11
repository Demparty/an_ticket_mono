import { Problem } from '../../platform/problems/problem.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** openapi.yaml: invoiceId maxLength. */
const MAX_INVOICE_ID_LENGTH = 128;

/** The callback's `order` and `invoiceId`; anything else names no payment (404). */
export function parseCallbackQuery(order: unknown, invoiceId: unknown) {
  if (
    typeof order !== 'string' ||
    !UUID.test(order) ||
    typeof invoiceId !== 'string' ||
    invoiceId.length === 0 ||
    invoiceId.length > MAX_INVOICE_ID_LENGTH
  )
    throw new Problem(404, 'not_found');
  return { orderId: order, invoiceId };
}
