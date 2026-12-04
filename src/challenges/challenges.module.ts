import { Controller, Get, Injectable, Module, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { OptionalAuth } from '../common/auth';
import { fail } from '../common/errors';
import { toChallengeView } from '../common/mappers';
import { PrismaService } from '../prisma/prisma.service';

const include = { company: true, _count: { select: { proposals: true } } } as const;

@Injectable()
export class ChallengesService {
  constructor(private readonly prisma: PrismaService) {}
  async list() { return (await this.prisma.challenge.findMany({ where: { status: 'published' }, include, orderBy: { deadline: 'asc' } })).map(toChallengeView); }
  async get(id: string) {
    const c = await this.prisma.challenge.findUnique({ where: { id }, include });
    if (!c || c.status !== 'published') fail('NOT_FOUND', 'We could not find that challenge.'); // pending, rejected and closed ones stay hidden
    return toChallengeView(c!);
  }
}

// Public read endpoints only in this round. Company, review, close and proposal endpoints come later.
@ApiTags('Challenges') @Controller('challenges')
export class ChallengesController {
  constructor(private readonly svc: ChallengesService) {}
  @OptionalAuth() @Get() list() { return this.svc.list(); }
  @OptionalAuth() @Get(':id') get(@Param('id') id: string) { return this.svc.get(id); }
}

@Module({ controllers: [ChallengesController], providers: [ChallengesService] })
export class ChallengesModule {}
