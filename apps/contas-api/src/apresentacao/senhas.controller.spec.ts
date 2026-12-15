import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FiltroErrosDominio, PUBLICADOR_NOTIFICACAO } from '@app/compartilhado';
import { RedefinirSenhaUseCase, SolicitarRecuperacaoSenhaUseCase, WEB_URL } from '../aplicacao';
import { HASHER_SENHA, TOKENS_RECUPERACAO, USUARIO_REPOSITORY } from '../dominio';
import { SenhasController } from './senhas.controller';

/** Rotas públicas do REQ02, com os status de docs/contratos.md. */
describe('Rotas de recuperação de senha da contas-api', () => {
  let app: INestApplication;
  let base: string;
  const publicados: unknown[] = [];

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [SenhasController],
      providers: [
        SolicitarRecuperacaoSenhaUseCase,
        RedefinirSenhaUseCase,
        { provide: USUARIO_REPOSITORY, useValue: { buscarPorEmail: async () => null } },
        { provide: TOKENS_RECUPERACAO, useValue: { consumir: async () => null } },
        { provide: HASHER_SENHA, useValue: {} },
        { provide: PUBLICADOR_NOTIFICACAO, useValue: { publicar: async (e: unknown) => void publicados.push(e) } },
        { provide: WEB_URL, useValue: 'http://web.local' },
      ],
    }).compile();

    app = modulo.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new FiltroErrosDominio());
    await app.listen(0);
    base = `${await app.getUrl()}/api`.replace('[::1]', 'localhost');
  });

  afterAll(() => app.close());

  const post = (caminho: string, corpo: unknown) =>
    fetch(`${base}${caminho}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });

  it('POST /senhas/recuperacao responde 202 para e-mail sem conta, sem publicar nada', async () => {
    const resposta = await post('/senhas/recuperacao', { email: 'ninguem@exemplo.com' });
    expect(resposta.status).toBe(202);
    expect(publicados).toHaveLength(0);
  });

  it('POST /senhas/redefinicao com token inválido responde 422 REGRA_VIOLADA', async () => {
    const resposta = await post('/senhas/redefinicao', { token: 'inventado', novaSenha: 'senha-nova-123' });
    expect(resposta.status).toBe(422);
    expect((await resposta.json()).erro.codigo).toBe('REGRA_VIOLADA');
  });

  it('POST /senhas/redefinicao sem a senha nova responde 400', async () => {
    const resposta = await post('/senhas/redefinicao', { token: 'qualquer' });
    expect(resposta.status).toBe(400);
  });
});
