import { DynamicModule, Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AdminGuard } from './admin.guard';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtStrategy } from './jwt.strategy';
import { RolesGuard } from './roles.guard';

/**
 * Módulo JWT compartilhado (estratégia + guards).
 * O `JwtModule` é exportado para que o serviço dono do login assine tokens
 * com o mesmo segredo usado para validá-los nos demais serviços.
 */
@Global()
@Module({})
export class JwtAuthModule {
  static forRoot(): DynamicModule {
    return {
      global: true,
      module: JwtAuthModule,
      imports: [
        PassportModule,
        JwtModule.registerAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService) => ({
            secret: config.get<string>('JWT_SECRET', 'dev-secret'),
            signOptions: {
              expiresIn: config.get<string>('JWT_EXPIRES_IN', '8h') as any,
            },
          }),
        }),
      ],
      providers: [JwtStrategy, JwtAuthGuard, AdminGuard, RolesGuard],
      exports: [
        JwtModule,
        PassportModule,
        JwtAuthGuard,
        AdminGuard,
        RolesGuard,
      ],
    };
  }
}
