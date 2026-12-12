import { Controller, Get, Headers, HttpCode, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../platform/http/principal.js';
import { Problem } from '../../platform/problems/problem.js';
import { CallbackSignature } from '../callback-signature.js';
import { parseCallbackQuery } from '../dto/callback.dto.js';
import { PaymentsService } from '../services/payments.service.js';

/** Verify.MN's paid notice: no sign-in, the HMAC signature is the proof (x-permission: null, D-28). */
@Public()
@Controller('payments/verify-mn/callback')
export class VerifyMnCallbackController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly signature: CallbackSignature,
  ) {}

  @Get()
  @HttpCode(204)
  async receive(
    @Req() req: Request,
    @Headers('x-verify-signature') header: unknown,
    @Query('order') order: unknown,
    @Query('invoiceId') invoiceId: unknown,
  ) {
    // originalUrl is the request target as received (prefix and encoded query included), which Verify.MN signs.
    if (!this.signature.isValid(header, req.originalUrl))
      throw new Problem(401, 'invalid_signature');
    const query = parseCallbackQuery(order, invoiceId);
    await this.payments.confirmCallback(
      query.orderId,
      query.invoiceId,
      header.trim(),
    );
  }
}
