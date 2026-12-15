import { EventoNotificacao, eventoIdDeterministico, IPublicadorNotificacao } from '@app/compartilhado';
import { AvisarConclusaoRegistro } from './avisar-conclusao';
import { ConcluirRegistro } from './concluir-registro';
import { CreditosClientFalso, novoRegistro, RegistroRepositorioEmMemoria } from './testes/dubles';

class PublicadorFalso implements IPublicadorNotificacao {
  publicados: EventoNotificacao[] = [];
  erro?: Error;
  async publicar(evento: EventoNotificacao) {
    if (this.erro) throw this.erro;
    this.publicados.push(evento);
  }
}

/** REQ11b: a conclusão publica REGISTRO_CONCLUIDO na fila de notificações. */
describe('ConcluirRegistro avisa a conclusão por e-mail (REQ11b)', () => {
  let repositorio: RegistroRepositorioEmMemoria;
  let creditos: CreditosClientFalso;
  let publicador: PublicadorFalso;
  let concluir: ConcluirRegistro;

  beforeEach(() => {
    repositorio = new RegistroRepositorioEmMemoria();
    creditos = new CreditosClientFalso();
    publicador = new PublicadorFalso();
    concluir = new ConcluirRegistro(repositorio, creditos, new AvisarConclusaoRegistro(publicador));
  });

  it('publica REGISTRO_CONCLUIDO para o dono, com os dados do registro', async () => {
    const { registroId } = await concluir.executar(novoRegistro());

    expect(publicador.publicados).toHaveLength(1);
    const evento = publicador.publicados[0];
    expect(evento).toMatchObject({
      eventoId: eventoIdDeterministico('REGISTRO_CONCLUIDO', registroId),
      tipo: 'REGISTRO_CONCLUIDO',
      usuarioId: 'user-1',
      dados: {
        registroId,
        url: 'https://exemplo.com/post',
        titulo: 'Post ofensivo',
        modo: 'TELA',
        tipoCarimbo: 'FREETSA',
        hashManifesto: 'a'.repeat(64),
      },
    });
    expect(Number.isNaN(Date.parse(evento.dados.concluidoEm as string))).toBe(false);
  });

  it('gravação em vídeo publica o mesmo tipo de evento, com modo VIDEO (REQ10)', async () => {
    await concluir.executar(novoRegistro({ modo: 'VIDEO' }));

    expect(publicador.publicados[0].tipo).toBe('REGISTRO_CONCLUIDO');
    expect(publicador.publicados[0].dados.modo).toBe('VIDEO');
  });

  it('conclusão repetida publica o mesmo eventoId (o worker manda um e-mail só)', async () => {
    await concluir.executar(novoRegistro());
    await concluir.executar(novoRegistro());

    expect(publicador.publicados).toHaveLength(2);
    expect(publicador.publicados[1].eventoId).toBe(publicador.publicados[0].eventoId);
  });

  it('falha ao publicar não desfaz a conclusão', async () => {
    publicador.erro = new Error('ElasticMQ fora do ar');

    const resultado = await concluir.executar(novoRegistro());

    expect(resultado.criado).toBe(true);
    expect(creditos.efetivadas).toEqual(['res-1']);
    expect(await repositorio.buscarPorId(resultado.registroId)).not.toBeNull();
  });

  it('não publica nada se a conclusão falha', async () => {
    creditos.erro = new Error('ECONNREFUSED');

    await expect(concluir.executar(novoRegistro())).rejects.toThrow('ECONNREFUSED');
    expect(publicador.publicados).toHaveLength(0);
  });
});
