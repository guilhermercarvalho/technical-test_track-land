import { DynamicModule, Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLog } from './audit.entity';
import { AuditService } from './audit.service';

@Global()
@Module({})
export class AuditModule {
  static forRoot(): DynamicModule {
    return {
      global: true,
      module: AuditModule,
      imports: [TypeOrmModule.forFeature([AuditLog])],
      providers: [AuditService],
      exports: [AuditService],
    };
  }
}
