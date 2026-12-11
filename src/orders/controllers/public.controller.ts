import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../platform/http/principal.js';
import { parseAttendeeName } from '../../tickets/dto/attendee.dto.js';
import { TicketsService } from '../../tickets/services/tickets.service.js';
import { parseOrderInput } from '../dto/order.dto.js';
import { OrdersService } from '../services/orders.service.js';
import { PublicEventsService } from '../services/public-events.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Buyers' routes: no sign-in (x-permission: null). */
@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly events: PublicEventsService,
    private readonly orders: OrdersService,
    private readonly tickets: TicketsService,
  ) {}

  @Get('events')
  async listEvents() {
    return { data: await this.events.list() };
  }

  @Get('events/:eventId')
  async getEvent(@Param('eventId', uuid) eventId: string) {
    return { data: await this.events.get(eventId) };
  }

  @Post('events/:eventId/orders')
  async createOrder(
    @Param('eventId', uuid) eventId: string,
    @Body() body: unknown,
    @Req() request: Request,
  ) {
    const input = parseOrderInput(body);
    // req.ip honours TRUST_PROXY (app.setup.ts); without a proxy it is the socket address.
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    return { data: await this.orders.create(eventId, input, ip) };
  }

  @Get('orders/:token')
  async getOrder(@Param('token') token: string) {
    return { data: await this.orders.getByToken(token) };
  }

  /** Only the order's own link names its tickets (D-31); a guest's ticket link has no such route. */
  @Put('orders/:token/tickets/:ticketId/name')
  async setAttendeeName(
    @Param('token') token: string,
    @Param('ticketId', uuid) ticketId: string,
    @Body() body: unknown,
  ) {
    const attendeeName = parseAttendeeName(body);
    const order = await this.orders.findByToken(token);
    return {
      data: await this.tickets.setAttendeeName(
        order.id,
        ticketId,
        attendeeName,
      ),
    };
  }
}
