import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { WorkerModule } from './worker.module';

/**
 * Worker de notificações (no T2: serviço Notificações com o Amazon SES).
 * Não abre porta HTTP: consome a fila `notificacoes` e manda os e-mails pelo SMTP (Mailpit no T3).
 */
async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  new Logger('notificacoes-worker').log(
    `worker iniciado (fila notificacoes, SMTP ${process.env.SMTP_HOST ?? 'mailpit'}:${process.env.SMTP_PORT ?? 1025})`,
  );
}

void bootstrap();
