import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  CurrentPrincipal,
  Roles,
  type Principal,
} from '../../platform/http/principal.js';
import { parseResolution } from '../dto/resolution.dto.js';
import { ReconciliationService } from '../services/reconciliation.service.js';

// A malformed id names nothing.
const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Mismatched payments for the admin (D-24, D-30). */
@Roles('admin')
@Controller('payments')
export class ReconciliationController {
  constructor(private readonly reconciliation: ReconciliationService) {}

  @Get('reconciliation')
  async list() {
    return { data: await this.reconciliation.list() };
  }

  @Post(':paymentId/issue')
  @HttpCode(200)
  async issue(
    @CurrentPrincipal() principal: Principal,
    @Param('paymentId', uuid) paymentId: string,
    @Body() body: unknown,
  ) {
    const { reason } = parseResolution(body);
    return {
      data: await this.reconciliation.issue(paymentId, {
        staffId: principal.staffId,
        reason,
      }),
    };
  }

  @Post(':paymentId/refund-mark')
  @HttpCode(200)
  async markRefunded(
    @CurrentPrincipal() principal: Principal,
    @Param('paymentId', uuid) paymentId: string,
    @Body() body: unknown,
  ) {
    const { reason } = parseResolution(body);
    return {
      data: await this.reconciliation.markRefunded(paymentId, {
        staffId: principal.staffId,
        reason,
      }),
    };
  }
}
