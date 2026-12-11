import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { CallbackSignature } from './callback-signature.js';
import { PublicPaymentsController } from './controllers/public-payments.controller.js';
import { VerifyMnCallbackController } from './controllers/verify-mn-callback.controller.js';
import { HoldExpiry } from './services/hold-expiry.service.js';
import { PaymentsService } from './services/payments.service.js';
import { VerifyMn } from './verify-mn.js';

/** QPay through Verify.MN (phase 3): invoices, the paid callback and hold expiry; reconciliation follows. */
@Module({
  imports: [OrdersModule],
  controllers: [PublicPaymentsController, VerifyMnCallbackController],
  providers: [
    PaymentsService,
    HoldExpiry,
    { provide: VerifyMn, useFactory: () => VerifyMn.fromEnv() },
    {
      provide: CallbackSignature,
      useFactory: () => CallbackSignature.fromEnv(),
    },
  ],
})
export class PaymentsModule {}
