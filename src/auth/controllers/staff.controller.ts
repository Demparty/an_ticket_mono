import {
  Body,
  Controller,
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
import {
  parseNewStaff,
  parseStaffPassword,
  parseStaffPatch,
} from '../dto/staff.dto.js';
import { StaffService } from '../services/staff.service.js';

// A malformed id names no staff member.
const staffId = new ParseUUIDPipe({
  errorHttpStatusCode: HttpStatus.NOT_FOUND,
});

@Controller('staff')
@Roles('admin')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  async list() {
    return { data: await this.staff.list() };
  }

  @Post()
  async create(@Body() body: unknown) {
    return { data: await this.staff.create(parseNewStaff(body)) };
  }

  @Patch(':staffId')
  async update(
    @CurrentPrincipal() principal: Principal,
    @Param('staffId', staffId) id: string,
    @Body() body: unknown,
  ) {
    return {
      data: await this.staff.update(
        principal.staffId,
        id,
        parseStaffPatch(body),
      ),
    };
  }

  @Put(':staffId/password')
  @HttpCode(204)
  async setPassword(
    @Param('staffId', staffId) id: string,
    @Body() body: unknown,
  ) {
    await this.staff.setPassword(id, parseStaffPassword(body));
  }
}
