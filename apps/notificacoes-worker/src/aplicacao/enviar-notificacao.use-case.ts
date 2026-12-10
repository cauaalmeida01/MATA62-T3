import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CATALOGO_MODELOS_EMAIL,
  CatalogoModelosEmail,
  CONTATO_USUARIO_CLIENT,
  Destinatario,
  DestinatarioNaoEncontrado,
  ENVIADOR_EMAIL,
  EventoNotificacao,
  EventoNotificacaoInvalido,
  IContatoUsuarioClient,
  IEnviadorEmail,
  INotificacoesEnviadas,
  NOTIFICACOES_ENVIADAS,
  TipoNotificacaoDesconhecido,
} from '../dominio';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResultadoEnvio = 'ENVIADA' | 'REPETIDA';

/**
 * REQ11b e comp. 08 Notificação por E-mail: transforma um evento da fila num e-mail.
 *
 * Ordem:
 *  1. eventoId já enviado? Não envia de novo (a fila entrega pelo menos uma vez).
 *  2. Escolhe o modelo pelo tipo, no catálogo. O caso de uso não conhece nenhum tipo.
 *  3. Resolve o destinatário: o e-mail do evento, se vier; senão, pergunta à contas-api.
 *  4. Monta, envia e só então registra o eventoId.
 *
 * Qualquer erro sobe: o consumidor não confirma a mensagem, a fila tenta de novo e,
 * depois de 3 recebimentos, ela vai para a notificacoes-dlq.
 */
@Injectable()
export class EnviarNotificacaoUseCase {
  private readonly logger = new Logger(EnviarNotificacaoUseCase.name);

  constructor(
    @Inject(CATALOGO_MODELOS_EMAIL) private readonly modelos: CatalogoModelosEmail,
    @Inject(CONTATO_USUARIO_CLIENT) private readonly contatos: IContatoUsuarioClient,
    @Inject(ENVIADOR_EMAIL) private readonly enviador: IEnviadorEmail,
    @Inject(NOTIFICACOES_ENVIADAS) private readonly enviadas: INotificacoesEnviadas,
  ) {}

  async executar(evento: EventoNotificacao): Promise<ResultadoEnvio> {
    // O eventoId é a chave da idempotência: sem um UUID válido, não dá para garantir um e-mail só.
    if (!UUID.test(evento?.eventoId ?? '')) {
      throw new EventoNotificacaoInvalido('Evento de notificação sem eventoId (UUID)');
    }

    if (await this.enviadas.jaEnviada(evento.eventoId)) {
      this.logger.log(`Evento ${evento.eventoId} (${evento.tipo}) já foi enviado; ignorando a repetição`);
      return 'REPETIDA';
    }

    const modelo = this.modelos.get(evento.tipo);
    if (!modelo) throw new TipoNotificacaoDesconhecido(String(evento.tipo));

    const destinatario = await this.destinatario(evento);
    const email = modelo.montar(evento, destinatario);

    await this.enviador.enviar({ ...email, para: destinatario });
    await this.enviadas.registrar(evento.eventoId, evento.tipo);

    this.logger.log(`E-mail ${evento.tipo} do evento ${evento.eventoId} enviado`);
    return 'ENVIADA';
  }

  private async destinatario(evento: EventoNotificacao): Promise<Destinatario> {
    if (evento.email?.trim()) return { email: evento.email.trim() };
    if (!evento.usuarioId) throw new EventoNotificacaoInvalido('Evento de notificação sem usuarioId e sem email');

    const contato = await this.contatos.buscarContato(evento.usuarioId);
    if (!contato) throw new DestinatarioNaoEncontrado(evento.usuarioId);
    return { email: contato.email, nome: contato.nome };
  }
}
