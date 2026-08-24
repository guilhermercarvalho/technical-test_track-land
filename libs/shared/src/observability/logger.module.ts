import { Module } from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import { multistream } from 'pino';
import pretty from 'pino-pretty';
import { trace } from '@opentelemetry/api';
import { createRotatingFileStream } from './rotating-file-stream';

// Mixin para adicionar trace_id e span_id a todos os logs
const otelMixin = () => {
  const span = trace.getActiveSpan();
  if (span) {
    const spanContext = span.spanContext();
    return {
      trace_id: spanContext.traceId,
      span_id: spanContext.spanId,
    };
  }
  return {};
};

@Module({
  imports: [
    PinoLoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL || 'info',
        // Mixin que adiciona trace_id e span_id do contexto ativo
        mixin: otelMixin,
        stream: process.env.LOG_TO_FILE === 'true'
          ? multistream([
            { stream: pretty({ colorize: true, ignore: 'pid,hostname' }) },
            { level: 'info', stream: createRotatingFileStream('./logs', 'app.log', 3) },
          ])
          : process.env.NODE_ENV !== 'production'
            ? pretty({ colorize: true, ignore: 'pid,hostname' })
            : undefined,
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
