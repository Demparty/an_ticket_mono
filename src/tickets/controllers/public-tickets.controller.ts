import { Controller, Get, Param } from '@nestjs/common';
import { Public } from '../../platform/http/principal.js';
import { TicketsService } from '../services/tickets.service.js';

/** A guest's ticket link: no sign-in (x-permission: null). Opening it is not an entry (§5). */
@Public()
@Controller('public/tickets')
export class PublicTicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get(':token')
  async get(@Param('token') token: string) {
    return { data: await this.tickets.getByToken(token) };
  }
}
