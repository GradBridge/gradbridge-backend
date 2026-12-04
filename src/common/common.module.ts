import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { AccessService } from './access.service';
import { AuthGuard } from './auth';
import { SupportService } from './support.service';

@Global()
@Module({
  providers: [PrismaService, AccessService, SupportService, { provide: APP_GUARD, useClass: AuthGuard }],
  exports: [PrismaService, AccessService, SupportService],
})
export class CommonModule {}
