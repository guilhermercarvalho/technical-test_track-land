import { Module } from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';
import pretty from 'pino-pretty';

const stream = pretty({
  levelFirst: true,
  colorize: true,
  ignore: 'time,hostname,pid',
});

@Module({
  imports: [
    PinoLoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL || 'info',
        stream: process.env.NODE_ENV !== 'production' ? stream : undefined,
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
