import { Global, Module } from '@nestjs/common';
import { PrismaService } from './database/prisma.service.js';

/** One database client for every module. */
@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PlatformModule {}
