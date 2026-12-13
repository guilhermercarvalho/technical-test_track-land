import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthSeeder } from './auth.seeder';
import { RefreshToken } from './refresh-token.entity';
import { User } from './user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, RefreshToken])],
  controllers: [AuthController],
  providers: [AuthService, AuthSeeder],
  exports: [AuthService],
})
export class AuthModule {}
