import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser, OptionalAuth, Public } from '../common/auth';
import { RegisterDto, RequestOtpDto, VerifyOtpDto } from './auth.dto';
import { AuthService } from './auth.service';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public() @Post('otp/request') @HttpCode(200)
  @ApiOperation({ summary: 'Send a one-time code to the account e-mail' })
  requestOtp(@Body() dto: RequestOtpDto) { return this.auth.requestOtp(dto.email); }

  @Public() @Post('otp/verify') @HttpCode(200)
  @ApiOperation({ summary: 'Verify the code; returns the SessionUser and the bearer token' })
  verify(@Body() dto: VerifyOtpDto) { return this.auth.verifyOtp(dto.email, dto.code); }

  @Public() @Post('register') @HttpCode(201)
  @ApiOperation({ summary: 'Register a student or a company (doctors and admins are invited)' })
  register(@Body() dto: RegisterDto) { return this.auth.register(dto); }

  @OptionalAuth() @Post('logout') @HttpCode(204) @ApiBearerAuth()
  async logout(@Req() req: { headers: Record<string, string | undefined> }) {
    const h = req.headers['authorization'] ?? '';
    await this.auth.logout(h.startsWith('Bearer ') ? h.slice(7).trim() : '');
  }

  @Get('me') @ApiBearerAuth()
  me(@CurrentUser() user: AuthUser) { return this.auth.me(user); }
}
