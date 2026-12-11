import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { PublicPaymentsController } from './controllers/public-payments.controller.js';
import { PaymentsService } from './services/payments.service.js';
import { VerifyMn } from './verify-mn.js';

/** QPay through Verify.MN (phase 3): invoices now; callback, expiry and reconciliation follow. */
@Module({
  imports: [OrdersModule],
  controllers: [PublicPaymentsController],
  providers: [
    PaymentsService,
    { provide: VerifyMn, useFactory: () => VerifyMn.fromEnv() },
  ],
})
export class PaymentsModule {}
