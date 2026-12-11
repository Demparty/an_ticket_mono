import { Module } from '@nestjs/common';
import { TicketsService } from './services/tickets.service.js';

/** Tickets, their links and attendee names (phase 4); orders issues and lists them. */
@Module({
  providers: [TicketsService],
  exports: [TicketsService],
})
export class TicketsModule {}
