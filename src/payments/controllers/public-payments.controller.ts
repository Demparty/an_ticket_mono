import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { Public } from '../../platform/http/principal.js';
import { PaymentsService } from '../services/payments.service.js';

/** The buyer's payment route: no sign-in (x-permission: null). */
@Public()
@Controller('public/orders/:token/payment')
export class PublicPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @HttpCode(200)
  async create(@Param('token') token: string) {
    return { data: await this.payments.invoiceForToken(token) };
  }
}
