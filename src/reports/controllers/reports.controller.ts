import {
  Controller,
  Get,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  CurrentPrincipal,
  Roles,
  type Principal,
} from '../../platform/http/principal.js';
import {
  parseAttended,
  parseBucket,
  parseDates,
  parseOrderFilter,
  parsePaging,
} from '../dto/report-query.dto.js';
import { reportWorkbook } from '../report-workbook.js';
import { ReportsService } from '../services/reports.service.js';

// A malformed id names nothing.
const uuid = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The admin's reports of one EVENT (D-38); a checker gets 403. */
@Roles('admin')
@Controller('events/:eventId')
export class ReportsController {
  private readonly logger = new Logger(ReportsController.name);

  constructor(private readonly reports: ReportsService) {}

  @Get('report')
  async report(
    @Param('eventId', uuid) eventId: string,
    @Query() query: unknown,
  ) {
    return {
      data: await this.reports.report(
        eventId,
        parseDates(query),
        parseBucket(query),
      ),
    };
  }

  @Get('report.xlsx')
  async download(
    @CurrentPrincipal() principal: Principal,
    @Param('eventId', uuid) eventId: string,
    @Query() query: unknown,
  ) {
    const dates = parseDates(query);
    const file = await reportWorkbook(
      await this.reports.workbook(eventId, dates),
    );
    // Who took the buyers' contacts, and when (D-38); the file itself is not kept.
    this.logger.log(
      `report.xlsx: event ${eventId}, staff ${principal.staffId}, from ${dates.from ?? '-'}, to ${dates.to ?? '-'}`,
    );
    return new StreamableFile(file, {
      type: XLSX,
      disposition: `attachment; filename="event-report-${eventId}.xlsx"`,
      length: file.length,
    });
  }

  @Get('orders')
  async orders(
    @Param('eventId', uuid) eventId: string,
    @Query() query: unknown,
  ) {
    const paging = parsePaging(query);
    const { data, total } = await this.reports.orders(
      eventId,
      parseDates(query),
      parseOrderFilter(query),
      paging,
    );
    return { data, meta: { total, ...paging } };
  }

  @Get('tickets')
  async tickets(
    @Param('eventId', uuid) eventId: string,
    @Query() query: unknown,
  ) {
    const paging = parsePaging(query);
    const { data, total } = await this.reports.tickets(
      eventId,
      { dates: parseDates(query), attended: parseAttended(query) },
      paging,
    );
    return { data, meta: { total, ...paging } };
  }
}
