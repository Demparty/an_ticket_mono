import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { CallbackSignature } from './callback-signature.js';
import { PublicPaymentsController } from './controllers/public-payments.controller.js';
import { ReconciliationController } from './controllers/reconciliation.controller.js';
import { VerifyMnCallbackController } from './controllers/verify-mn-callback.controller.js';
import { HoldExpiry } from './services/hold-expiry.service.js';
import { PaymentsService } from './services/payments.service.js';
import { ReconciliationService } from './services/reconciliation.service.js';
import { VerifyMn } from './verify-mn.js';

/** QPay through Verify.MN (phase 3): invoices, the paid callback, hold expiry and the admin's reconciliation. */
@Module({
  imports: [OrdersModule, EmailModule],
  controllers: [
    PublicPaymentsController,
    VerifyMnCallbackController,
    ReconciliationController,
  ],
  providers: [
    PaymentsService,
    HoldExpiry,
    ReconciliationService,
    { provide: VerifyMn, useFactory: () => VerifyMn.fromEnv() },
    {
      provide: CallbackSignature,
      useFactory: () => CallbackSignature.fromEnv(),
    },
  ],
})
export class PaymentsModule {}
