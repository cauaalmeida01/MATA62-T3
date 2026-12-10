import { createHash } from 'node:crypto';

/**
 * Contrato da fila `notificacoes` (docs/contratos.md, seção 4; ADR-016).
 *
 * Qualquer serviço que precise mandar um e-mail publica um EventoNotificacao por esta
 * porta. Quem publica não conhece SQS nem SMTP: o notificacoes-worker consome a fila,
 * escolhe o modelo pelo `tipo` e envia.
 *
 * A implementação com SQS fica em libs/infra (SqsPublicadorNotificacao).
 *
 * Exemplo (recuperação de senha, com e-mail direto e sem usuarioId):
 *
 *   await publicador.publicar({
 *     eventoId: randomUUID(),
 *     tipo: 'RECUPERACAO_SENHA',
 *     email: 'ana@exemplo.com',
 *     dados: { link: 'http://localhost:8080/senha/nova?token=...' },
 *   });
 */

/** Tipos de evento que o notificacoes-worker sabe enviar. Tipo novo = modelo novo no worker. */
export const TIPOS_NOTIFICACAO = ['REGISTRO_CONCLUIDO', 'REGISTRO_FALHOU', 'RECUPERACAO_SENHA'] as const;
export type TipoNotificacao = (typeof TIPOS_NOTIFICACAO)[number];

export interface EventoNotificacao {
  /**
   * UUID do evento. O worker guarda os enviados e ignora um eventoId repetido.
   * Se o mesmo fato pode ser publicado mais de uma vez (chamada repetida, retentativa),
   * use eventoIdDeterministico() para o e-mail não sair em dobro.
   */
  eventoId: string;
  tipo: TipoNotificacao;
  /** Dono do evento. O worker busca nome e e-mail na contas-api. */
  usuarioId?: string;
  /** E-mail direto. Se vier, tem prioridade sobre o usuarioId (ex.: RECUPERACAO_SENHA). */
  email?: string;
  /** Campos que o modelo do tipo usa (ver docs/contratos.md). */
  dados: Record<string, unknown>;
}

export const PUBLICADOR_NOTIFICACAO = Symbol('PUBLICADOR_NOTIFICACAO');

export interface IPublicadorNotificacao {
  /** Publica o evento na fila. Lança erro se a fila não aceitar: quem chama decide o que fazer. */
  publicar(evento: EventoNotificacao): Promise<void>;
}

/** Namespace fixo do Veridit para os UUIDs determinísticos (formato da versão 5, RFC 4122). */
const NAMESPACE_VERIDIT = Buffer.from('3f0c6a1e9b4d4c8a8e2f7d5b1a6c9e04', 'hex');

/**
 * UUID sempre igual para o mesmo tipo e a mesma chave, no formato da versão 5 (SHA-1).
 * Ex.: eventoIdDeterministico('REGISTRO_CONCLUIDO', registroId). Publicar duas vezes o mesmo
 * fato gera o mesmo eventoId, e o worker manda um e-mail só.
 */
export function eventoIdDeterministico(tipo: TipoNotificacao, chave: string): string {
  const bytes = createHash('sha1')
    .update(NAMESPACE_VERIDIT)
    .update(`${tipo}:${chave}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // versão 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
