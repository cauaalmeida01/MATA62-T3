import { EventoNotificacao, eventoIdDeterministico, IPublicadorNotificacao } from '@app/compartilhado';
import { ICreditosClient, ISolicitacaoWorkerRepository, MensagemFilaCapturaV1, SolicitacaoWorker } from '../dominio';
import { AvisarFalhaRegistro } from './avisar-falha-registro';
import { ProcessarDlqUseCase } from './processar-dlq.use-case';

class PublicadorFalso implements IPublicadorNotificacao {
  publicados: EventoNotificacao[] = [];
  erro?: Error;
  async publicar(evento: EventoNotificacao) {
    if (this.erro) throw this.erro;
    this.publicados.push(evento);
  }
}

class CreditosFalso implements ICreditosClient {
  liberadas: string[] = [];
  async liberarReserva(reservaId: string) {
    this.liberadas.push(reservaId);
  }
}

class SolicitacoesFalso implements Pick<ISolicitacaoWorkerRepository, 'buscarPorId' | 'marcarFalhou'> {
  solicitacao: SolicitacaoWorker | null = null;
  falhas: string[] = [];
  async buscarPorId() {
    return this.solicitacao;
  }
  async marcarFalhou(id: string) {
    this.falhas.push(id);
  }
}

const mensagem: MensagemFilaCapturaV1 = {
  versao: 1,
  solicitacaoId: '11111111-1111-4111-8111-111111111111',
  reservaId: '22222222-2222-4222-8222-222222222222',
  userId: '33333333-3333-4333-8333-333333333333',
  url: 'https://exemplo.com/fora',
  titulo: 'Página fora do ar',
  modo: 'TELA',
  solicitadoEm: '2026-11-12T13:00:00.000Z',
};

function montar() {
  const publicador = new PublicadorFalso();
  const creditos = new CreditosFalso();
  const solicitacoes = new SolicitacoesFalso();
  const dlq = new ProcessarDlqUseCase(
    solicitacoes as unknown as ISolicitacaoWorkerRepository,
    creditos,
    new AvisarFalhaRegistro(publicador),
  );
  return { publicador, creditos, solicitacoes, dlq };
}

describe('ProcessarDlqUseCase avisa a falha por e-mail (comp. 08)', () => {
  it('depois de liberar o crédito, publica REGISTRO_FALHOU com eventoId da solicitação', async () => {
    const { publicador, creditos, solicitacoes, dlq } = montar();

    await dlq.executar(mensagem);

    expect(creditos.liberadas).toEqual([mensagem.reservaId]);
    expect(solicitacoes.falhas).toEqual([mensagem.solicitacaoId]);
    expect(publicador.publicados).toEqual([
      {
        eventoId: eventoIdDeterministico('REGISTRO_FALHOU', mensagem.solicitacaoId),
        tipo: 'REGISTRO_FALHOU',
        usuarioId: mensagem.userId,
        dados: {
          solicitacaoId: mensagem.solicitacaoId,
          url: mensagem.url,
          titulo: mensagem.titulo,
          motivo: expect.stringContaining('Falha definitiva'),
        },
      },
    ]);
  });

  it('a mesma mensagem da DLQ processada de novo gera o mesmo eventoId', async () => {
    const { publicador, dlq } = montar();

    await dlq.executar(mensagem);
    await dlq.executar(mensagem);

    expect(publicador.publicados[1].eventoId).toBe(publicador.publicados[0].eventoId);
  });

  it('falha ao publicar não impede a liberação do crédito nem a marcação FALHOU', async () => {
    const { publicador, creditos, solicitacoes, dlq } = montar();
    publicador.erro = new Error('ElasticMQ fora do ar');

    await expect(dlq.executar(mensagem)).resolves.toBeUndefined();
    expect(creditos.liberadas).toEqual([mensagem.reservaId]);
    expect(solicitacoes.falhas).toEqual([mensagem.solicitacaoId]);
  });

  it('não avisa falha de solicitação que já está CONCLUIDA', async () => {
    const { publicador, solicitacoes, dlq } = montar();
    solicitacoes.solicitacao = { status: 'CONCLUIDA' } as SolicitacaoWorker;

    await dlq.executar(mensagem);

    expect(publicador.publicados).toHaveLength(0);
  });
});
