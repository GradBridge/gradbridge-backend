import { CanActivate, ExecutionContext, Injectable, SetMetadata, createParamDecorator } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AccountRole, CompanyStatus } from './enums';
import { fail } from './errors';

export interface AuthUser {
  id: string; name: string; email: string; role: AccountRole;
  department: string | null; companyId: string | null; companyStatus: CompanyStatus | null;
}
/** Anonymous callers are represented by null. */
export type Viewer = AuthUser | null;

export const IS_PUBLIC = 'isPublic';
export const IS_OPTIONAL = 'isOptionalAuth';
/** No token needed and none read (login, register). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Visitors allowed; a valid token (if sent) identifies the caller, a bad/expired one is treated as a visitor. */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL, true);
export const Roles = (...roles: AccountRole[]) => SetMetadata('roles', roles);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): Viewer => ctx.switchToHttp().getRequest().user ?? null);

export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const optional = !!this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL, targets);
    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers['authorization'] ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    let user: AuthUser | null = null;
    let suspended = false;
    if (token) {
      const s = await this.prisma.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: { include: { company: true } } } });
      if (s && s.expiresAt > new Date()) {
        if (s.user.status === 'suspended') suspended = true;
        else {
          user = {
            id: s.user.id, name: s.user.name, email: s.user.email, role: s.user.role as AccountRole,
            department: s.user.department, companyId: s.user.companyId, companyStatus: (s.user.company?.status as CompanyStatus) ?? null,
          };
        }
      }
    }
    if (suspended) fail('FORBIDDEN', 'This account is suspended. Please contact the faculty administrator.');
    if (!user && !optional) fail('UNAUTHENTICATED', 'Please sign in to continue.');
    req.user = user;

    const roles = this.reflector.getAllAndOverride<AccountRole[]>('roles', targets);
    if (roles?.length && (!user || !roles.includes(user.role))) fail('FORBIDDEN', 'Your account type is not allowed to do this.');
    return true;
  }
}
