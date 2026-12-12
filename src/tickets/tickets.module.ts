import { Module } from '@nestjs/common';
import { CheckInsController } from './controllers/check-ins.controller.js';
import { PublicTicketsController } from './controllers/public-tickets.controller.js';
import { CheckInService } from './services/check-in.service.js';
import { TicketsService } from './services/tickets.service.js';
import { TicketLinks } from './ticket-links.js';

/** Tickets, their links, attendee names and the gate check-in; orders issues and lists them. */
@Module({
  controllers: [PublicTicketsController, CheckInsController],
  providers: [
    TicketsService,
    CheckInService,
    { provide: TicketLinks, useFactory: () => TicketLinks.fromEnv() },
  ],
  exports: [TicketsService, TicketLinks],
})
export class TicketsModule {}
