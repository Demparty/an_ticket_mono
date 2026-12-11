import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../platform/http/principal.js';
import { Problem } from '../../platform/problems/problem.js';
import { parseOrderInput } from '../dto/order.dto.js';
import { OrdersService } from '../services/orders.service.js';
import { PublicEventsService } from '../services/public-events.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const MAX_TOKEN_LENGTH = 128;

/** Buyers' routes: no sign-in (x-permission: null). */
@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly events: PublicEventsService,
    private readonly orders: OrdersService,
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
    if (token.length > MAX_TOKEN_LENGTH) throw new Problem(404, 'not_found');
    return { data: await this.orders.getByToken(token) };
  }
}
