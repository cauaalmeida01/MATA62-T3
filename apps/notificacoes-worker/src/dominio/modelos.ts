import type { EventoNotificacao } from '@app/compartilhado';

/** Mensagem da fila `notificacoes` (docs/contratos.md, seção 4). O contrato mora em libs/infra. */
export type { EventoNotificacao, TipoNotificacao } from '@app/compartilhado';

/** Para quem vai o e-mail. O nome é opcional: quem publica só com e-mail (ex.: RECUPERACAO_SENHA) não tem nome. */
export interface Destinatario {
  email: string;
  nome?: string;
}

/** E-mail pronto para enviar: assunto e corpo em texto simples e em HTML. */
export interface EmailMontado {
  assunto: string;
  texto: string;
  html: string;
}

export interface EmailParaEnviar extends EmailMontado {
  para: Destinatario;
}

/**
 * Um modelo de e-mail por tipo de evento. Lança EventoInvalido se faltar
 * um campo que o modelo exige em `dados`.
 */
export interface ModeloEmail {
  montar(evento: EventoNotificacao, destinatario: Destinatario): EmailMontado;
}
