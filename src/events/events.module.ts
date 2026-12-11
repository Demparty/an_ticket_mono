import { Module } from '@nestjs/common';
import { EventsController } from './controllers/events.controller.js';
import { AssignmentsService } from './services/assignments.service.js';
import { EventsService } from './services/events.service.js';

/** EVENT settings, buyer-limit history and checker assignments. */
@Module({
  controllers: [EventsController],
  providers: [EventsService, AssignmentsService],
})
export class EventsModule {}
