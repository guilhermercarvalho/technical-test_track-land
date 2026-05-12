// src/infrastructure/logger/logger.module.ts
import { Module } from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import { multistream } from 'pino';
import pretty from 'pino-pretty';
import { createRotatingFileStream } from './rotating-file-stream';

@Module({
  imports: [
    PinoLoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL || 'info',
        // Em produção (ou quando LOG_TO_FILE=true), usa múltiplos destinos
        stream: process.env.LOG_TO_FILE === 'true'
          ? multistream([
            // Stream para o console (pino-pretty para facilitar leitura)
            { stream: pretty({ colorize: true, ignore: 'pid,hostname' }) },
            // Stream para arquivo rotativo
            { level: 'info', stream: createRotatingFileStream('./logs', 'app.log', 3) },
          ])
          : process.env.NODE_ENV !== 'production'
            ? pretty({ colorize: true, ignore: 'pid,hostname' })
            : undefined, // em produção sem arquivo usa stdout padrão (json)

        serializers: {
          req: () => undefined,
          res: () => undefined,
        },
      },
    }),
  ],
  exports: [PinoLoggerModule],
})
export class LoggerModule { }
