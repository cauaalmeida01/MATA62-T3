import { DeleteMessageCommand, Message } from '@aws-sdk/client-sqs';
import { eventoIdDeterministico } from '@app/compartilhado';
import { criarCatalogoModelos, EnviarNotificacaoUseCase } from './aplicacao';
import {
  ContatoUsuario,
  DestinatarioNaoEncontrado,
  EmailParaEnviar,
  EventoNotificacao,
  EventoNotificacaoInvalido,
  IContatoUsuarioClient,
  IEnviadorEmail,
  INotificacoesEnviadas,
  TipoNotificacao,
  TipoNotificacaoDesconhecido,
} from './dominio';
import { SqsNotificacoesConsumer } from './infra';

class EnviadorFalso implements IEnviadorEmail {
  enviados: EmailParaEnviar[] = [];
  erro?: Error;
  async enviar(email: EmailParaEnviar) {
    if (this.erro) throw this.erro;
    this.enviados.push(email);
  }
}

class ContatosFalso implements IContatoUsuarioClient {
  contatos = new Map<string, ContatoUsuario>([['user-1', { nome: 'Ana Souza', email: 'ana@exemplo.com' }]]);
  consultas: string[] = [];
  async buscarContato(usuarioId: string) {
    this.consultas.push(usuarioId);
    return this.contatos.get(usuarioId) ?? null;
  }
}

class EnviadasEmMemoria implements INotificacoesEnviadas {
  ids = new Map<string, TipoNotificacao>();
  async jaEnviada(eventoId: string) {
    return this.ids.has(eventoId);
  }
  async registrar(eventoId: string, tipo: TipoNotificacao) {
    this.ids.set(eventoId, tipo);
  }
}

const HASH = 'ab'.repeat(32);

function concluido(extra: Partial<EventoNotificacao> = {}): EventoNotificacao {
  return {
    eventoId: eventoIdDeterministico('REGISTRO_CONCLUIDO', 'reg-1'),
    tipo: 'REGISTRO_CONCLUIDO',
    usuarioId: 'user-1',
    dados: {
      registroId: 'reg-1',
      url: 'https://exemplo.com/post?a=1&b=<2>',
      titulo: 'Post ofensivo',
      concluidoEm: '2026-11-12T13:01:11.000Z',
      tipoCarimbo: 'FREETSA',
      hashManifesto: HASH,
    },
    ...extra,
  };
}

function montar() {
  const enviador = new EnviadorFalso();
  const contatos = new ContatosFalso();
  const enviadas = new EnviadasEmMemoria();
  const casoDeUso = new EnviarNotificacaoUseCase(
    criarCatalogoModelos({ webUrl: 'http://localhost:8080/' }),
    contatos,
    enviador,
    enviadas,
  );
  return { enviador, contatos, enviadas, casoDeUso };
}

describe('EnviarNotificacaoUseCase (comp. 08, REQ11b)', () => {
  it('envia o e-mail de registro concluído para o dono, buscando o contato na contas-api', async () => {
    const { enviador, contatos, enviadas, casoDeUso } = montar();

    expect(await casoDeUso.executar(concluido())).toBe('ENVIADA');

    expect(contatos.consultas).toEqual(['user-1']);
    expect(enviador.enviados).toHaveLength(1);
    const email = enviador.enviados[0];
    expect(email.para).toEqual({ email: 'ana@exemplo.com', nome: 'Ana Souza' });
    expect(email.assunto).toBe('Sua captura de tela foi concluída: Post ofensivo');
    expect(email.texto).toContain('https://exemplo.com/post?a=1&b=<2>');
    expect(email.texto).toContain(HASH);
    expect(email.texto).toContain('12/11/2026');
    expect(email.texto).toContain('http://localhost:8080/registros/reg-1');
    expect(enviadas.ids.has(concluido().eventoId)).toBe(true);
  });

  it.each([
    ['TELA', 'Sua captura de tela foi concluída'],
    ['VIDEO', 'Sua gravação em vídeo foi concluída'],
    [undefined, 'Sua captura de tela foi concluída'],
  ])('modo %s: assunto, texto e HTML dizem "%s" (REQ11b e REQ10)', async (modo, frase) => {
    const { enviador, casoDeUso } = montar();

    await casoDeUso.executar(concluido({ dados: { ...concluido().dados, modo } }));

    const email = enviador.enviados[0];
    expect(email.assunto).toBe(`${frase}: Post ofensivo`);
    expect(email.texto).toContain(frase);
    expect(email.html).toContain(frase);
  });

  it('escapa no HTML o que veio do usuário', async () => {
    const { enviador, casoDeUso } = montar();

    await casoDeUso.executar(concluido({ dados: { ...concluido().dados, titulo: '<script>x</script>' } }));

    expect(enviador.enviados[0].html).not.toContain('<script>');
    expect(enviador.enviados[0].html).toContain('&lt;script&gt;');
    expect(enviador.enviados[0].html).toContain('b=&lt;2&gt;');
  });

  it('não reenvia um eventoId que já foi enviado', async () => {
    const { enviador, casoDeUso } = montar();

    await casoDeUso.executar(concluido());
    const segunda = await casoDeUso.executar(concluido());

    expect(segunda).toBe('REPETIDA');
    expect(enviador.enviados).toHaveLength(1);
  });

  it('usa o e-mail do evento quando vem (recuperação de senha), sem consultar a contas-api', async () => {
    const { enviador, contatos, casoDeUso } = montar();

    await casoDeUso.executar({
      eventoId: '22222222-2222-4222-8222-222222222222',
      tipo: 'RECUPERACAO_SENHA',
      email: 'bia@exemplo.com',
      dados: { link: 'http://localhost:8080/senha/nova?token=abc' },
    });

    expect(contatos.consultas).toEqual([]);
    expect(enviador.enviados[0].para).toEqual({ email: 'bia@exemplo.com' });
    expect(enviador.enviados[0].texto).toContain('http://localhost:8080/senha/nova?token=abc');
    expect(enviador.enviados[0].texto).toContain('30 minutos');
  });

  it('avisa a falha com o motivo resumido e a devolução do crédito', async () => {
    const { enviador, casoDeUso } = montar();

    await casoDeUso.executar({
      eventoId: eventoIdDeterministico('REGISTRO_FALHOU', 'sol-1'),
      tipo: 'REGISTRO_FALHOU',
      usuarioId: 'user-1',
      dados: { solicitacaoId: 'sol-1', url: 'https://exemplo.com/fora', titulo: 'Fora do ar', motivo: 'x'.repeat(500) },
    });

    const email = enviador.enviados[0];
    expect(email.texto).toContain('https://exemplo.com/fora');
    expect(email.texto).toContain('crédito reservado para esta captura foi devolvido');
    expect(email.texto).not.toContain('x'.repeat(300));
  });

  it('tipo desconhecido é erro e não envia nada', async () => {
    const { enviador, enviadas, casoDeUso } = montar();

    await expect(casoDeUso.executar(concluido({ tipo: 'BOAS_VINDAS' as TipoNotificacao }))).rejects.toBeInstanceOf(
      TipoNotificacaoDesconhecido,
    );
    expect(enviador.enviados).toHaveLength(0);
    expect(enviadas.ids.size).toBe(0);
  });

  it('usuário inexistente na contas-api é erro', async () => {
    const { casoDeUso } = montar();

    await expect(casoDeUso.executar(concluido({ usuarioId: 'fantasma' }))).rejects.toBeInstanceOf(
      DestinatarioNaoEncontrado,
    );
  });

  it.each([
    ['sem eventoId UUID', { eventoId: 'nao-e-uuid' }],
    ['sem destinatário', { usuarioId: undefined }],
    ['sem campo que o modelo exige', { dados: { registroId: 'reg-1' } }],
  ])('evento inválido (%s) é erro', async (_caso, extra) => {
    const { enviador, casoDeUso } = montar();

    await expect(casoDeUso.executar(concluido(extra))).rejects.toBeInstanceOf(EventoNotificacaoInvalido);
    expect(enviador.enviados).toHaveLength(0);
  });

  it('se o SMTP falha, não registra o envio (a retentativa manda de novo)', async () => {
    const { enviador, enviadas, casoDeUso } = montar();
    enviador.erro = new Error('ECONNREFUSED');

    await expect(casoDeUso.executar(concluido())).rejects.toThrow('ECONNREFUSED');
    expect(enviadas.ids.size).toBe(0);
  });
});

describe('SqsNotificacoesConsumer', () => {
  function consumidor(executar: jest.Mock) {
    const send = jest.fn().mockResolvedValue({});
    const consumer = new SqsNotificacoesConsumer({ executar } as never, { send } as never);
    return { send, consumer };
  }

  const mensagem = (evento: EventoNotificacao): Message => ({
    MessageId: 'm-1',
    ReceiptHandle: 'recibo-1',
    Body: JSON.stringify(evento),
  });

  it('confirma (apaga) a mensagem depois de enviar', async () => {
    const executar = jest.fn().mockResolvedValue('ENVIADA');
    const { send, consumer } = consumidor(executar);

    await consumer.processarMensagemUnica(mensagem(concluido()));

    expect(executar).toHaveBeenCalledWith(concluido());
    expect(send.mock.calls[0][0]).toBeInstanceOf(DeleteMessageCommand);
  });

  it('não confirma a mensagem quando o envio falha (a fila tenta de novo e depois manda à DLQ)', async () => {
    const executar = jest.fn().mockRejectedValue(new Error('SMTP fora'));
    const { send, consumer } = consumidor(executar);

    await expect(consumer.processarMensagemUnica(mensagem(concluido()))).rejects.toThrow('SMTP fora');
    expect(send).not.toHaveBeenCalled();
  });
});
