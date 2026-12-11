import { Module } from '@nestjs/common';
import { PublicTicketsController } from './controllers/public-tickets.controller.js';
import { TicketsService } from './services/tickets.service.js';
import { TicketLinks } from './ticket-links.js';

/** Tickets, their links and attendee names (phase 4); orders issues and lists them. */
@Module({
  controllers: [PublicTicketsController],
  providers: [
    TicketsService,
    { provide: TicketLinks, useFactory: () => TicketLinks.fromEnv() },
  ],
  exports: [TicketsService],
})
export class TicketsModule {}
