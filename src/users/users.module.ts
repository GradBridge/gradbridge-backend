import { Body, Controller, Get, Injectable, Module, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser } from '../common/auth';
import { DEPARTMENTS, TEXT_SIZES } from '../common/enums';
import { invalid } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';

export class ProfilePatchDto {
  @IsOptional() @IsString() @MinLength(2, { message: 'Please enter your name.' }) @MaxLength(120) name?: string;
  @IsOptional() @IsIn([...DEPARTMENTS], { message: 'Please choose one of the faculty departments.' }) department?: (typeof DEPARTMENTS)[number];
}
export class PreferencesPatchDto {
  @IsOptional() @IsIn([...TEXT_SIZES], { message: 'Text size must be normal or large.' }) textSize?: 'normal' | 'large';
  @IsOptional() @IsBoolean() highContrast?: boolean;
  @IsOptional() @IsBoolean() notifyEmail?: boolean;
  @IsOptional() @IsBoolean() notifyDigest?: boolean;
  @IsOptional() @IsBoolean() notifyDefense?: boolean;
}
export const DEFAULT_PREFERENCES = { textSize: 'normal', highContrast: false, notifyEmail: true, notifyDigest: false, notifyDefense: true };

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}
  private async profileOf(id: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id }, include: { company: true } });
    return { id: u.id, name: u.name, email: u.email, role: u.role, ...(u.department ? { department: u.department } : {}), ...(u.company ? { companyName: u.company.name } : {}) };
  }
  getProfile(u: AuthUser) { return this.profileOf(u.id); }
  async updateProfile(u: AuthUser, p: ProfilePatchDto) {
    if (p.department !== undefined && u.role !== 'student' && u.role !== 'doctor') invalid('department', 'Only students and doctors have a department.');
    await this.prisma.user.update({ where: { id: u.id }, data: { ...(p.name !== undefined ? { name: p.name.trim() } : {}), ...(p.department !== undefined ? { department: p.department } : {}) } });
    return this.profileOf(u.id);
  }
  private async prefsOf(id: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id }, select: { preferences: true } });
    return { ...DEFAULT_PREFERENCES, ...((u.preferences as object | null) ?? {}) };
  }
  getPreferences(u: AuthUser) { return this.prefsOf(u.id); }
  async updatePreferences(u: AuthUser, p: PreferencesPatchDto) {
    const next = { ...(await this.prefsOf(u.id)), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) };
    await this.prisma.user.update({ where: { id: u.id }, data: { preferences: next } });
    return next;
  }
}

@ApiTags('Profile and preferences') @ApiBearerAuth() @Controller('me')
export class UsersController {
  constructor(private readonly svc: UsersService) {}
  @Get('profile') profile(@CurrentUser() u: AuthUser) { return this.svc.getProfile(u); }
  @Patch('profile') updateProfile(@CurrentUser() u: AuthUser, @Body() dto: ProfilePatchDto) { return this.svc.updateProfile(u, dto); }
  @Get('preferences') prefs(@CurrentUser() u: AuthUser) { return this.svc.getPreferences(u); }
  @Patch('preferences') updatePrefs(@CurrentUser() u: AuthUser, @Body() dto: PreferencesPatchDto) { return this.svc.updatePreferences(u, dto); }
}

@Module({ controllers: [UsersController], providers: [UsersService] })
export class UsersModule {}
