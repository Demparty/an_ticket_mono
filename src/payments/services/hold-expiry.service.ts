import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { OrdersService } from '../../orders/services/orders.service.js';
import { PaymentsService } from './payments.service.js';

const INTERVAL_MS = 60_000;
const PAGE = 100;

/** D-28: every minute, lapsed holds are settled with Verify.MN. Safe on several instances: every write is guarded. */
@Injectable()
export class HoldExpiry implements OnModuleDestroy {
  private readonly logger = new Logger(HoldExpiry.name);
  private timer: NodeJS.Timeout | undefined;
  private running = false;

  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  /** Called by main.ts only, so tests run settleLapsedHolds themselves. */
  start() {
    clearInterval(this.timer);
    this.timer = setInterval(() => void this.tick(), INTERVAL_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /**
   * Every lapsed order once, page by page, so orders that keep failing never crowd out the rest. A failure
   * leaves that order reserved for the next run.
   */
  async settleLapsedHolds(now = new Date()) {
    let afterId: string | undefined;
    for (;;) {
      const page = await this.orders.lapsedHolds(now, PAGE, afterId);
      for (const { id } of page) {
        try {
          await this.payments.settleLapsedHold(id, now);
        } catch (error) {
          this.logger.warn(`Order ${id} not settled yet`, error);
        }
      }
      if (page.length < PAGE) return;
      afterId = page[page.length - 1].id;
    }
  }

  // A slow run is not overlapped by the next one.
  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      await this.settleLapsedHolds();
    } catch (error) {
      this.logger.error('Hold expiry run failed', error);
    } finally {
      this.running = false;
    }
  }
}
