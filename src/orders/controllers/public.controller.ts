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
import {
  BuyerAuth,
  CurrentBuyer,
  type BuyerPrincipal,
} from '../../platform/http/buyer-principal.js';
import { clientIp } from '../../platform/http/client-ip.js';
import { Public } from '../../platform/http/principal.js';
import { parseAttendeeName } from '../../tickets/dto/attendee.dto.js';
import { TicketsService } from '../../tickets/services/tickets.service.js';
import { parseOrderInput } from '../dto/order.dto.js';
import { OrdersService } from '../services/orders.service.js';
import { PublicEventsService } from '../services/public-events.service.js';

const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

/** Buyer-facing routes. Event list is public; order actions require buyer Google auth (D-45). */
@Controller('public')
export class PublicController {
  constructor(
    private readonly events: PublicEventsService,
    private readonly orders: OrdersService,
    private readonly tickets: TicketsService,
  ) {}

  @Public()
  @Get('events')
  async listEvents() {
    return { data: await this.events.list() };
  }

  @Public()
  @Get('events/:eventId')
  async getEvent(@Param('eventId', uuid) eventId: string) {
    return { data: await this.events.get(eventId) };
  }

  @BuyerAuth()
  @Get('orders')
  async listMyOrders(@CurrentBuyer() buyer: BuyerPrincipal) {
    return { data: await this.orders.listMine(buyer.buyerId) };
  }

  @BuyerAuth()
  @Post('events/:eventId/orders')
  async createOrder(
    @Param('eventId', uuid) eventId: string,
    @Body() body: unknown,
    @Req() request: Request,
    @CurrentBuyer() buyer: BuyerPrincipal,
  ) {
    const input = parseOrderInput(body);
    return {
      data: await this.orders.create(
        eventId,
        input,
        clientIp(request),
        buyer.buyerId,
      ),
    };
  }

  @BuyerAuth()
  @Get('orders/:token')
  async getOrder(
    @Param('token') token: string,
    @CurrentBuyer() buyer: BuyerPrincipal,
  ) {
    return { data: await this.orders.getByToken(token, buyer.buyerId) };
  }

  /** Only the order's own buyer names its tickets (D-31); a guest's ticket link has no such route. */
  @BuyerAuth()
  @Put('orders/:token/tickets/:ticketId/name')
  async setAttendeeName(
    @Param('token') token: string,
    @Param('ticketId', uuid) ticketId: string,
    @Body() body: unknown,
    @CurrentBuyer() buyer: BuyerPrincipal,
  ) {
    const attendeeName = parseAttendeeName(body);
    const order = await this.orders.findByToken(token, buyer.buyerId);
    return {
      data: await this.tickets.setAttendeeName(
        order.id,
        ticketId,
        attendeeName,
      ),
    };
  }
}
