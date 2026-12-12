import type { InvoiceStatus } from './verify-mn.js';

const REPLAY_WINDOW_MS = 5 * 60 * 1000;
const MAX_SIGNATURES = 4096;

/** Share the lookup for the same signed delivery; a newly signed provider retry may see a newer state. */
export class CallbackLookups {
  private readonly lookups = new Map<
    string,
    { expiresAt: number; result: Promise<InvoiceStatus> }
  >();

  read(signature: string, lookup: () => Promise<InvoiceStatus>) {
    const now = Date.now();
    const existing = this.lookups.get(signature);
    if (existing && existing.expiresAt > now) return existing.result;
    this.lookups.delete(signature);
    if (this.lookups.size >= MAX_SIGNATURES) {
      const oldest = this.lookups.keys().next();
      if (!oldest.done) this.lookups.delete(oldest.value);
    }
    const result = lookup();
    this.lookups.set(signature, { expiresAt: now + REPLAY_WINDOW_MS, result });
    return result.catch((error: unknown) => {
      // Transport failures can recover on retry; don't discard a newer lookup.
      if (this.lookups.get(signature)?.result === result)
        this.lookups.delete(signature);
      throw error;
    });
  }
}
