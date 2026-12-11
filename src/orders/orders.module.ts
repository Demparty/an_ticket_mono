import { Module } from '@nestjs/common';
import { PublicController } from './controllers/public.controller.js';
import { OrdersService } from './services/orders.service.js';
import { PublicEventsService } from './services/public-events.service.js';

/** The buyer's side: public EVENTs, seat holds and the private order link (phase 2). */
@Module({
  controllers: [PublicController],
  providers: [PublicEventsService, OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
