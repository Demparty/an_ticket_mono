import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  CurrentPrincipal,
  type Principal,
} from '../../platform/http/principal.js';
import { parseScan } from '../dto/check-in.dto.js';
import { CheckInService } from '../services/check-in.service.js';

/** The gate: any staff role (x-permission [admin, checker]); a checker only at an assigned EVENT. */
@Controller('events/:eventId/check-ins')
export class CheckInsController {
  constructor(private readonly checkIns: CheckInService) {}

  // Every scan outcome is an answer, not an error (D-36).
  @Post()
  @HttpCode(HttpStatus.OK)
  async check(
    @CurrentPrincipal() principal: Principal,
    // A malformed id names nothing. Inline: a module-level pipe used once trips no-useless-assignment.
    @Param(
      'eventId',
      new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND }),
    )
    eventId: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.checkIns.check(principal, eventId, () =>
        parseScan(body),
      ),
    };
  }
}
