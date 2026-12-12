import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import {
  BuyerAuth,
  CurrentBuyer,
  type BuyerPrincipal,
} from '../../platform/http/buyer-principal.js';
import { PaymentsService } from '../services/payments.service.js';

/** Buyer starts payment for their own order (D-45). */
@Controller('public/orders/:token/payment')
export class PublicPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @BuyerAuth()
  @Post()
  @HttpCode(200)
  async create(
    @Param('token') token: string,
    @CurrentBuyer() buyer: BuyerPrincipal,
  ) {
    return { data: await this.payments.invoiceForToken(token, buyer.buyerId) };
  }
}
