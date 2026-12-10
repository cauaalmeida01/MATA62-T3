import { eventoIdDeterministico } from './publicador-notificacao.port';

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
