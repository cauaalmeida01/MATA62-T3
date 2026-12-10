import { Module } from '@nestjs/common';
import { criarCatalogoModelos, EnviarNotificacaoUseCase } from './aplicacao';
import { CATALOGO_MODELOS_EMAIL, CONTATO_USUARIO_CLIENT, ENVIADOR_EMAIL, NOTIFICACOES_ENVIADAS } from './dominio';
import {
  HttpContatoUsuarioClient,
  NotificacoesDatabaseService,
  PostgresNotificacoesEnviadas,
  SmtpEnviadorEmail,
  SqsNotificacoesConsumer,
} from './infra';

/**
 * Serviço Notificações (comp. 08 Notificação por E-mail do Grupo 4).
 * Raiz de composição: o único lugar que liga cada porta ao adaptador (DIP).
 * Trocar Mailpit por SES = trocar o ENVIADOR_EMAIL aqui.
 */
@Module({
  providers: [
    NotificacoesDatabaseService,
    EnviarNotificacaoUseCase,
    SqsNotificacoesConsumer,
    {
      provide: CATALOGO_MODELOS_EMAIL,
      useFactory: () => criarCatalogoModelos({ webUrl: process.env.WEB_URL ?? 'http://localhost:8080' }),
    },
    { provide: ENVIADOR_EMAIL, useFactory: () => new SmtpEnviadorEmail() },
    { provide: CONTATO_USUARIO_CLIENT, useFactory: () => new HttpContatoUsuarioClient() },
    { provide: NOTIFICACOES_ENVIADAS, useClass: PostgresNotificacoesEnviadas },
  ],
})
export class WorkerModule {}
