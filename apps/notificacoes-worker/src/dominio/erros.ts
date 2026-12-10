import { ErroDominio, RecursoNaoEncontrado, RegraDeNegocioViolada } from '@app/compartilhado';

/** Nenhum modelo cadastrado para o tipo. A mensagem volta para a fila e, após 3 tentativas, vai para a DLQ. */
export class TipoNotificacaoDesconhecido extends RegraDeNegocioViolada {
  constructor(tipo: string) {
    super(`Não há modelo de e-mail para o tipo de notificação ${tipo}`);
  }
}

/** Evento sem destinatário ou sem um campo que o modelo exige. */
export class EventoNotificacaoInvalido extends RegraDeNegocioViolada {}

/** usuarioId que a contas-api não conhece. */
export class DestinatarioNaoEncontrado extends RecursoNaoEncontrado {
  constructor(usuarioId: string) {
    super(`Usuário ${usuarioId} não encontrado na contas-api`);
  }
}

/** Falha de SMTP ou de rota interna: vale tentar de novo. */
export class FalhaIntegracaoNotificacao extends ErroDominio {
  readonly codigo = 'ERRO_INTERNO';
}
