import { Module } from '@nestjs/common';
import { HealthModule, JwtAuthGuard, PUBLICADOR_NOTIFICACAO, TOKENS_REVOGADOS } from '@app/compartilhado';
import { ContasDatabaseService, PostgresTokensRevogados, SqsPublicadorNotificacao } from '@app/infra';
import {
  CadastrarUsuarioUseCase,
  ConsultarContatoUseCase,
  LogarUseCase,
  RedefinirSenhaUseCase,
  SairUseCase,
  SolicitarRecuperacaoSenhaUseCase,
  WEB_URL,
} from './aplicacao';
import { ContasController, ContasInternasController, SenhasController } from './apresentacao';
import {
  CREDITOS_CLIENT,
  EMISSOR_TOKEN,
  HASHER_SENHA,
  PROTETOR_CPF,
  TOKENS_RECUPERACAO,
  USUARIO_REPOSITORY,
} from './dominio';
import {
  AesProtetorCpf,
  HttpCreditosClient,
  JwtEmissorToken,
  PostgresTokensRecuperacaoRepository,
  PostgresUsuarioRepository,
  ScryptHasherSenha,
} from './infra';

/**
 * Serviço Contas (comp. 01 Cadastro de Usuário, 02 Acesso e Sessão): REQ01, REQ02, REQ03, REQ04,
 * e a rota interna de contato usada pelo notificacoes-worker.
 * Aqui é o único lugar que liga cada porta (interface) ao adaptador concreto.
 */
@Module({
  imports: [HealthModule.para('contas-api')],
  controllers: [ContasController, ContasInternasController, SenhasController],
  providers: [
    ContasDatabaseService,
    JwtAuthGuard,
    CadastrarUsuarioUseCase,
    LogarUseCase,
    SairUseCase,
    ConsultarContatoUseCase,
    SolicitarRecuperacaoSenhaUseCase,
    RedefinirSenhaUseCase,
    { provide: USUARIO_REPOSITORY, useClass: PostgresUsuarioRepository },
    { provide: TOKENS_RECUPERACAO, useClass: PostgresTokensRecuperacaoRepository },
    { provide: PUBLICADOR_NOTIFICACAO, useFactory: () => new SqsPublicadorNotificacao() },
    { provide: WEB_URL, useValue: process.env.WEB_URL ?? 'http://localhost:8080' },
    { provide: HASHER_SENHA, useValue: new ScryptHasherSenha() },
    { provide: PROTETOR_CPF, useFactory: () => new AesProtetorCpf() },
    { provide: EMISSOR_TOKEN, useFactory: () => new JwtEmissorToken() },
    { provide: CREDITOS_CLIENT, useFactory: () => new HttpCreditosClient() },
    {
      provide: TOKENS_REVOGADOS,
      useFactory: (db: ContasDatabaseService) => new PostgresTokensRevogados(db),
      inject: [ContasDatabaseService],
    },
  ],
})
export class AppModule {}
