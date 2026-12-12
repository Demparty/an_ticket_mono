import { Module } from '@nestjs/common';
import { TicketsModule } from '../tickets/tickets.module.js';
import { Smtp2Go } from './smtp2go.js';
import { TicketEmailService } from './ticket-email.service.js';

@Module({
  imports: [TicketsModule],
  providers: [
    { provide: Smtp2Go, useFactory: () => Smtp2Go.fromEnv() },
    TicketEmailService,
  ],
  exports: [TicketEmailService],
})
export class EmailModule {}
