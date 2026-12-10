import { Inject, Injectable, Logger } from '@nestjs/common';
import { eventoIdDeterministico, IPublicadorNotificacao, PUBLICADOR_NOTIFICACAO } from '@app/compartilhado';
import { MensagemFilaCapturaV1 } from '../dominio';

/**
 * Aviso de falha (comp. 08): depois que a DLQ liberou o crédito, publica REGISTRO_FALHOU
 * na fila `notificacoes` (ADR-016).
 *
 * - O eventoId vem do solicitacaoId: se a mesma mensagem da DLQ for processada de novo,
 *   o notificacoes-worker manda um e-mail só.
 * - Falhar ao publicar não desfaz a liberação do crédito nem a marcação FALHOU: o erro
 *   vai para o log e o processamento da DLQ segue.
 */
@Injectable()
export class AvisarFalhaRegistro {
  private readonly logger = new Logger(AvisarFalhaRegistro.name);

  constructor(@Inject(PUBLICADOR_NOTIFICACAO) private readonly publicador: IPublicadorNotificacao) {}

  async avisar(mensagem: MensagemFilaCapturaV1, motivo: string): Promise<void> {
    try {
      await this.publicador.publicar({
        eventoId: eventoIdDeterministico('REGISTRO_FALHOU', mensagem.solicitacaoId),
        tipo: 'REGISTRO_FALHOU',
        usuarioId: mensagem.userId,
        dados: {
          solicitacaoId: mensagem.solicitacaoId,
          url: mensagem.url,
          titulo: mensagem.titulo,
          motivo,
        },
      });
    } catch (erro) {
      this.logger.error(
        `Solicitação ${mensagem.solicitacaoId} marcada como FALHOU, mas o aviso por e-mail não foi publicado: ${erro instanceof Error ? erro.message : String(erro)}`,
      );
    }
  }
}
