import { Injectable, Logger } from '@nestjs/common';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { AuthUser, hashToken } from '../common/auth';
import { DEPARTMENTS, STUDENT_EMAIL_DOMAIN } from '../common/enums';
import { fail, invalid } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './auth.dto';

export const OTP_TTL_SECONDS = 300;
export const OTP_RESEND_SECONDS = 30;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_LOCK_MS = 5 * 60_000;
const DEV_CODE = '123456';

const norm = (e: string) => e.trim().toLowerCase();
const hashCode = (email: string, code: string) => createHash('sha256').update(`${email}:${code}`).digest('hex');
const maskEmail = (e: string) => {
  const [name, domain] = e.split('@');
  return `${name[0]}${'*'.repeat(Math.max(2, name.length - 1))}@${domain}`;
};

@Injectable()
export class AuthService {
  private readonly log = new Logger('Auth');
  constructor(private readonly prisma: PrismaService) {}

  private fixedOtp() { return process.env.DEV_FIXED_OTP === 'true'; }

  async requestOtp(rawEmail: string) {
    const email = norm(rawEmail);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) fail('NOT_FOUND', 'We could not find an account with that e-mail. Please register first.');
    if (user!.status === 'suspended') fail('FORBIDDEN', 'This account is suspended. Please contact the faculty administrator.');

    const now = new Date();
    const existing = await this.prisma.otpChallenge.findUnique({ where: { email } });
    if (existing?.lockedUntil && existing.lockedUntil > now) this.locked(existing.lockedUntil);
    const failedAttempts = existing?.lockedUntil && existing.lockedUntil <= now ? 0 : (existing?.failedAttempts ?? 0);

    const code = this.fixedOtp() ? DEV_CODE : String(randomInt(0, 1_000_000)).padStart(6, '0');
    const data = {
      codeHash: hashCode(email, code), expiresAt: new Date(now.getTime() + OTP_TTL_SECONDS * 1000),
      lastSentAt: now, failedAttempts, lockedUntil: null,
    };
    await this.prisma.otpChallenge.upsert({ where: { email }, create: { email, ...data }, update: data });
    // No mail provider yet: the code goes to the server log in development only.
    if (process.env.NODE_ENV !== 'production') this.log.log(`OTP for ${email}: ${code}`);
    return { sentTo: maskEmail(email), expiresInSeconds: OTP_TTL_SECONDS, resendAfterSeconds: OTP_RESEND_SECONDS };
  }

  private locked(until: Date): never {
    const mins = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
    return fail('OTP_LOCKED', `Too many wrong codes. Please try again in ${mins} minute${mins === 1 ? '' : 's'}.`);
  }

  async verifyOtp(rawEmail: string, rawCode: string) {
    const email = norm(rawEmail);
    const code = rawCode.trim();
    const user = await this.prisma.user.findUnique({ where: { email }, include: { company: true } });
    const ch = await this.prisma.otpChallenge.findUnique({ where: { email } });
    const now = new Date();

    if (ch?.lockedUntil && ch.lockedUntil > now) this.locked(ch.lockedUntil);
    if (user?.status === 'suspended') fail('FORBIDDEN', 'This account is suspended. Please contact the faculty administrator.');

    const failedBefore = ch?.lockedUntil && ch.lockedUntil <= now ? 0 : (ch?.failedAttempts ?? 0);
    const expected = ch?.codeHash ?? '';
    const given = hashCode(email, code);
    const sameLen = expected.length === given.length;
    const matches = !!user && !!ch && ch.expiresAt > now && sameLen && timingSafeEqual(Buffer.from(expected), Buffer.from(given));

    if (!matches) {
      // Unknown e-mails get the same answer as wrong codes, so the endpoint does not reveal who has an account.
      const failed = failedBefore + 1;
      if (ch) {
        const lock = failed >= OTP_MAX_ATTEMPTS ? new Date(now.getTime() + OTP_LOCK_MS) : null;
        await this.prisma.otpChallenge.update({ where: { email }, data: { failedAttempts: failed, lockedUntil: lock } });
        if (lock) this.locked(lock);
      }
      const expired = !!ch && ch.expiresAt <= now;
      return fail('OTP_INVALID', expired ? 'That code has expired. Please request a new one.' : 'That code is not correct. Please check it and try again.',
        { attemptsLeft: Math.max(0, OTP_MAX_ATTEMPTS - failed) });
    }

    await this.prisma.otpChallenge.delete({ where: { email } });
    if (user!.status === 'invited') await this.prisma.user.update({ where: { id: user!.id }, data: { status: 'active' } });
    const token = randomBytes(32).toString('base64url');
    const ttlHours = Number(process.env.SESSION_TTL_HOURS ?? 168);
    await this.prisma.session.create({ data: { tokenHash: hashToken(token), userId: user!.id, expiresAt: new Date(now.getTime() + ttlHours * 3_600_000) } });
    return { ...this.sessionUser(user!), token };
  }

  sessionUser(u: { id: string; name: string; email: string; role: string; companyId: string | null; company?: { status: string } | null }) {
    return {
      id: u.id, name: u.name, email: u.email, role: u.role,
      ...(u.companyId ? { companyId: u.companyId, companyStatus: u.company?.status } : {}),
    };
  }

  async me(user: AuthUser) {
    return { id: user.id, name: user.name, email: user.email, role: user.role,
      ...(user.companyId ? { companyId: user.companyId, companyStatus: user.companyStatus } : {}) };
  }

  async register(dto: RegisterDto) {
    const email = norm(dto.email);
    const name = dto.name.trim();
    if (dto.role === 'student') {
      if (!email.endsWith(STUDENT_EMAIL_DOMAIN)) invalid('email', `Students must register with a faculty e-mail ending in ${STUDENT_EMAIL_DOMAIN}.`);
      if (!dto.department || !(DEPARTMENTS as readonly string[]).includes(dto.department)) invalid('department', 'Please choose your department.');
    } else if (!dto.companyName?.trim()) invalid('companyName', 'Please enter your company name.');

    if (await this.prisma.user.findUnique({ where: { email } })) fail('CONFLICT', 'An account with this e-mail already exists. Please sign in instead.', { field: 'email' });

    if (dto.role === 'student') {
      await this.prisma.user.create({ data: { name, email, role: 'student', status: 'active', department: dto.department } });
    } else {
      const workEmail = norm(dto.workEmail ?? email);
      await this.prisma.$transaction(async (tx) => {
        const company = await tx.company.create({
          data: {
            name: dto.companyName!.trim(), domain: workEmail.split('@')[1] ?? '', workEmail,
            registrationNumber: dto.registrationNumber?.trim() ?? '', website: dto.website?.trim() ?? '',
            status: 'unverified', jobFairs: [], about: '',
          },
        });
        await tx.user.create({ data: { name, email, role: 'company', status: 'active', companyId: company.id } });
      });
    }
    return { email };
  }

  async logout(token: string) {
    if (token) await this.prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
}
