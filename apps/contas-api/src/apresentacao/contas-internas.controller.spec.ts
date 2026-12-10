import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { FiltroErrosDominio } from '@app/compartilhado';
import { ConsultarContatoUseCase } from '../aplicacao';
import { IUsuarioRepository, USUARIO_REPOSITORY, Usuario } from '../dominio';
import { ContasInternasController } from './contas-internas.controller';

const ana = new Usuario({
  id: randomUUID(),
  nome: 'Ana Souza',
  email: 'ana@exemplo.com',
  senhaHash: 'hash',
  tipo: 'COMUM',
  cpfCifrado: 'cifrado',
  cpfHash: 'h'.repeat(64),
  oab: null,
  telefone: '71 99999-0000',
  criadoEm: new Date('2026-11-01T12:00:00Z'),
});

const usuarios: Pick<IUsuarioRepository, 'buscarPorId'> = {
  buscarPorId: async (id) => (id === ana.id ? ana : null),
};

/** Rota interna GET /api/internal/usuarios/:id/contato, com o formato de erro de docs/contratos.md. */
describe('Rota interna de contato da contas-api', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ContasInternasController],
      providers: [ConsultarContatoUseCase, { provide: USUARIO_REPOSITORY, useValue: usuarios }],
    }).compile();

    app = modulo.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new FiltroErrosDominio());
    await app.listen(0);
    base = `${await app.getUrl()}/api`.replace('[::1]', 'localhost');
  });

  afterAll(() => app.close());

  it('responde 200 só com nome e e-mail', async () => {
    const resposta = await fetch(`${base}/internal/usuarios/${ana.id}/contato`);

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ nome: 'Ana Souza', email: 'ana@exemplo.com' });
  });

  it('responde 404 NAO_ENCONTRADO para id inexistente', async () => {
    const resposta = await fetch(`${base}/internal/usuarios/${randomUUID()}/contato`);

    expect(resposta.status).toBe(404);
    expect((await resposta.json()).erro.codigo).toBe('NAO_ENCONTRADO');
  });
});
