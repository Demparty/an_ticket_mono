import { Global, Module } from '@nestjs/common';
import { PrismaService } from './database/prisma.service.js';
import { IpKeys } from './http/client-ip.js';

/** One database client and one IP keying for every module. */
@Global()
@Module({
  providers: [PrismaService, IpKeys],
  exports: [PrismaService, IpKeys],
})
export class PlatformModule {}
