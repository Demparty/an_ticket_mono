import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { CallbackSignature } from './callback-signature.js';
import { PublicPaymentsController } from './controllers/public-payments.controller.js';
import { VerifyMnCallbackController } from './controllers/verify-mn-callback.controller.js';
import { PaymentsService } from './services/payments.service.js';
import { VerifyMn } from './verify-mn.js';

/** QPay through Verify.MN (phase 3): invoices and the paid callback; expiry and reconciliation follow. */
@Module({
  imports: [OrdersModule],
  controllers: [PublicPaymentsController, VerifyMnCallbackController],
  providers: [
    PaymentsService,
    { provide: VerifyMn, useFactory: () => VerifyMn.fromEnv() },
    {
      provide: CallbackSignature,
      useFactory: () => CallbackSignature.fromEnv(),
    },
  ],
})
export class PaymentsModule {}
