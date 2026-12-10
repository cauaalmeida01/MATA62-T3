import { SendMessageCommand } from '@aws-sdk/client-sqs';
import { EventoNotificacao, eventoIdDeterministico } from './publicador-notificacao.port';
import { SqsPublicadorNotificacao } from './sqs-publicador-notificacao';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('eventoIdDeterministico', () => {
  it('gera sempre o mesmo UUID para o mesmo tipo e a mesma chave', () => {
    const id = eventoIdDeterministico('REGISTRO_CONCLUIDO', 'registro-1');
    expect(id).toMatch(UUID);
    expect(eventoIdDeterministico('REGISTRO_CONCLUIDO', 'registro-1')).toBe(id);
  });

  it('muda quando muda o tipo ou a chave', () => {
    const id = eventoIdDeterministico('REGISTRO_CONCLUIDO', 'x');
    expect(eventoIdDeterministico('REGISTRO_FALHOU', 'x')).not.toBe(id);
    expect(eventoIdDeterministico('REGISTRO_CONCLUIDO', 'y')).not.toBe(id);
  });
});

describe('SqsPublicadorNotificacao', () => {
  const evento: EventoNotificacao = {
    eventoId: '11111111-1111-4111-8111-111111111111',
    tipo: 'RECUPERACAO_SENHA',
    email: 'ana@exemplo.com',
    dados: { link: 'http://localhost:8080/senha/nova?token=abc' },
  };

  function montar() {
    const send = jest.fn().mockResolvedValue({});
    const publicador = new SqsPublicadorNotificacao({ filaUrl: 'http://fila/notificacoes', sqsClient: { send } as never });
    return { send, publicador };
  }

  it('manda o evento como JSON para a fila de notificações', async () => {
    const { send, publicador } = montar();

    await publicador.publicar(evento);

    const comando = send.mock.calls[0][0] as SendMessageCommand;
    expect(comando.input.QueueUrl).toBe('http://fila/notificacoes');
    expect(JSON.parse(comando.input.MessageBody!)).toEqual(evento);
  });

  it('recusa evento sem destinatário (nem usuarioId nem email)', async () => {
    const { send, publicador } = montar();

    await expect(publicador.publicar({ ...evento, email: undefined })).rejects.toThrow('usuarioId ou email');
    expect(send).not.toHaveBeenCalled();
  });

  it('recusa tipo desconhecido', async () => {
    const { publicador } = montar();

    await expect(publicador.publicar({ ...evento, tipo: 'BOAS_VINDAS' as never })).rejects.toThrow('desconhecido');
  });
});
