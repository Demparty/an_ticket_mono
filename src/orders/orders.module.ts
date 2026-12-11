import { Module } from '@nestjs/common';
import { TicketsModule } from '../tickets/tickets.module.js';
import { PublicController } from './controllers/public.controller.js';
import { OrdersService } from './services/orders.service.js';
import { PublicEventsService } from './services/public-events.service.js';

/** The buyer's side: public EVENTs, seat holds and the private order link (phase 2). */
@Module({
  imports: [TicketsModule],
  controllers: [PublicController],
  providers: [PublicEventsService, OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
