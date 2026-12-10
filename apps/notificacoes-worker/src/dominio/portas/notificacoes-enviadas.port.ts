import { TipoNotificacao } from '../modelos';

export const NOTIFICACOES_ENVIADAS = Symbol('NOTIFICACOES_ENVIADAS');

/** Registro dos eventos já enviados (tabela notificacoes.enviadas): é o que dá a idempotência. */
export interface INotificacoesEnviadas {
  jaEnviada(eventoId: string): Promise<boolean>;
  /** Idempotente: registrar de novo o mesmo eventoId não é erro. */
  registrar(eventoId: string, tipo: TipoNotificacao): Promise<void>;
}
