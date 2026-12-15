import { Inject, Injectable, Logger } from '@nestjs/common';
import { eventoIdDeterministico, IPublicadorNotificacao, PUBLICADOR_NOTIFICACAO } from '@app/compartilhado';
import { Registro } from '../dominio/registro';

/**
 * REQ11b (tela) e REQ10 (vídeo): avisa o dono por e-mail que o registro foi concluído,
 * publicando REGISTRO_CONCLUIDO na fila `notificacoes` (ADR-016).
 *
 * - O eventoId vem do registroId: concluir de novo o mesmo registro publica o mesmo
 *   eventoId, e o notificacoes-worker manda um e-mail só.
 * - Falhar ao publicar nunca desfaz a conclusão: o registro já está gravado e o crédito
 *   efetivado. O erro vai para o log e a conclusão segue.
 */
@Injectable()
export class AvisarConclusaoRegistro {
  private readonly logger = new Logger(AvisarConclusaoRegistro.name);

  constructor(@Inject(PUBLICADOR_NOTIFICACAO) private readonly publicador: IPublicadorNotificacao) {}

  async avisar(registro: Registro): Promise<void> {
    const dados = registro.paraDados();
    try {
      await this.publicador.publicar({
        eventoId: eventoIdDeterministico('REGISTRO_CONCLUIDO', dados.id),
        tipo: 'REGISTRO_CONCLUIDO',
        usuarioId: dados.userId,
        dados: {
          registroId: dados.id,
          url: dados.url,
          titulo: dados.titulo,
          modo: dados.modo,
          concluidoEm: dados.criadoEm.toISOString(),
          tipoCarimbo: dados.carimbo.fonte,
          hashManifesto: dados.manifestoSha256,
        },
      });
    } catch (erro) {
      this.logger.error(
        `Registro ${dados.id} concluído, mas o aviso por e-mail não foi publicado: ${erro instanceof Error ? erro.message : String(erro)}`,
      );
    }
  }
}
