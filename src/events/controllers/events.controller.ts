import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  CurrentPrincipal,
  Roles,
  type Principal,
} from '../../platform/http/principal.js';
import { parseEventPatch, parseNewEvent } from '../dto/event.dto.js';
import { AssignmentsService } from '../services/assignments.service.js';
import { EventsService } from '../services/events.service.js';

// A malformed id names nothing.
const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@Controller('events')
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly assignments: AssignmentsService,
  ) {}

  @Get()
  async list(@CurrentPrincipal() principal: Principal) {
    return { data: await this.events.list(principal) };
  }

  @Post()
  @Roles('admin')
  async create(@Body() body: unknown) {
    return { data: await this.events.create(parseNewEvent(body)) };
  }

  @Get(':eventId')
  async get(
    @CurrentPrincipal() principal: Principal,
    @Param('eventId', uuid) eventId: string,
  ) {
    return { data: await this.events.get(principal, eventId) };
  }

  @Patch(':eventId')
  @Roles('admin')
  async update(
    @CurrentPrincipal() principal: Principal,
    @Param('eventId', uuid) eventId: string,
    @Body() body: unknown,
  ) {
    const patch = parseEventPatch(body);
    return {
      data: await this.events.update(principal.staffId, eventId, patch),
    };
  }

  @Delete(':eventId')
  @Roles('admin')
  @HttpCode(204)
  async delete(@Param('eventId', uuid) eventId: string) {
    await this.events.delete(eventId);
  }

  @Get(':eventId/buyer-limit-changes')
  @Roles('admin')
  async buyerLimitChanges(@Param('eventId', uuid) eventId: string) {
    return { data: await this.events.buyerLimitChanges(eventId) };
  }

  @Get(':eventId/assignments')
  @Roles('admin')
  async listAssignments(@Param('eventId', uuid) eventId: string) {
    return { data: await this.assignments.list(eventId) };
  }

  @Put(':eventId/assignments/:staffId')
  @Roles('admin')
  @HttpCode(204)
  async assign(
    @Param('eventId', uuid) eventId: string,
    @Param('staffId', uuid) staffId: string,
  ) {
    await this.assignments.assign(eventId, staffId);
  }

  @Delete(':eventId/assignments/:staffId')
  @Roles('admin')
  @HttpCode(204)
  async unassign(
    @Param('eventId', uuid) eventId: string,
    @Param('staffId', uuid) staffId: string,
  ) {
    await this.assignments.unassign(eventId, staffId);
  }
}
