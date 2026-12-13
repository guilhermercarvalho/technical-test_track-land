import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { IsString, MinLength } from 'class-validator';
import { AuthService } from './auth.service';

class LoginDto {
  @ApiProperty({ example: 'dev' })
  @IsString()
  @MinLength(1)
  username!: string;

  @ApiProperty({ example: 'dev-pass' })
  @IsString()
  @MinLength(1)
  password!: string;
}

class RefreshDto {
  @ApiProperty({ description: 'Refresh token opaco retornado no login' })
  @IsString()
  @MinLength(1)
  refreshToken!: string;
}

class LogoutDto {
  @ApiProperty({ description: 'Refresh token a revogar' })
  @IsString()
  @MinLength(1)
  refreshToken!: string;
}

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @ApiOperation({ summary: 'Autenticar e obter access + refresh token' })
  @ApiOkResponse({
    description: 'Tokens emitidos',
    schema: {
      example: {
        accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
        refreshToken: 'opaque-token',
        tokenType: 'Bearer',
        expiresIn: '15m',
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Credenciais inválidas' })
  login(@Body() body: LoginDto, @Req() req: Request) {
    return this.authService.login(body.username, body.password, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Rotacionar refresh token e emitir novo access' })
  refresh(@Body() body: RefreshDto, @Req() req: Request) {
    return this.authService.refresh(body.refreshToken, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revogar refresh token' })
  logout(@Body() body: LogoutDto, @Req() req: Request) {
    return this.authService.logout(body.refreshToken, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
