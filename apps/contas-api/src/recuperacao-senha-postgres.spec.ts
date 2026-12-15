import { randomUUID } from 'node:crypto';
import { ContasDatabaseService } from '@app/infra';
import { RedefinirSenhaUseCase } from './aplicacao';
import { TokenRecuperacao, Usuario } from './dominio';
import { PostgresTokensRecuperacaoRepository, PostgresUsuarioRepository, ScryptHasherSenha } from './infra';

/**
 * REQ02 com PostgreSQL de verdade: o uso único do token depende do UPDATE ... RETURNING.
 * Precisa de TEST_DATABASE_URL (a CI sobe um PostgreSQL para isso).
 * Localmente: TEST_DATABASE_URL=postgresql://veridit:veridit@localhost:5432/veridit npm test
 */
const urlTeste = process.env.TEST_DATABASE_URL;
const descrever = urlTeste ? describe : describe.skip;

descrever('Recuperação de senha no PostgreSQL', () => {
  let db: ContasDatabaseService;
  let usuarios: PostgresUsuarioRepository;
  let tokens: PostgresTokensRecuperacaoRepository;
  const hasher = new ScryptHasherSenha();

  beforeAll(async () => {
    process.env.DATABASE_URL = urlTeste;
    db = new ContasDatabaseService();
    await db.garantirSchema();
    usuarios = new PostgresUsuarioRepository(db);
    tokens = new PostgresTokensRecuperacaoRepository(db);
  });

  afterAll(async () => {
    await db.onModuleDestroy();
  });

  async function criarUsuario() {
    const id = randomUUID();
    await usuarios.criar(
      new Usuario({
        id,
        nome: 'Ana',
        email: `${id}@exemplo.com`,
        senhaHash: await hasher.gerarHash('senha-antiga'),
        tipo: 'COMUM',
        cpfCifrado: 'x',
        cpfHash: randomUUID().replace(/-/g, '').padEnd(64, '0'),
        oab: null,
        telefone: null,
        criadoEm: new Date(),
      }),
    );
    return id;
  }

  async function novoToken(usuarioId: string, minutos = 30) {
    const token = TokenRecuperacao.gerar();
    await tokens.salvar({ tokenHash: token.hash, usuarioId, expiraEm: new Date(Date.now() + minutos * 60_000) });
    return token;
  }

  it('10 trocas ao mesmo tempo com o mesmo link: só uma passa', async () => {
    const usuarioId = await criarUsuario();
    const token = await novoToken(usuarioId);
    const redefinir = new RedefinirSenhaUseCase(usuarios, tokens, hasher);

    const resultados = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => redefinir.executar({ token: token.valor, novaSenha: `senha-nova-${i}` })),
    );

    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const usuario = await usuarios.buscarPorId(usuarioId);
    expect(await hasher.conferir('senha-antiga', usuario!.senhaHash)).toBe(false);
  });

  it('token vencido não é consumido', async () => {
    const usuarioId = await criarUsuario();
    const token = await novoToken(usuarioId, -1);
    expect(await tokens.consumir(token.hash)).toBeNull();
  });

  it('trocar a senha invalida os outros links abertos do usuário', async () => {
    const usuarioId = await criarUsuario();
    const antigo = await novoToken(usuarioId);
    const atual = await novoToken(usuarioId);
    expect(await tokens.consumir(atual.hash)).toBe(usuarioId);
    await tokens.invalidarAbertos(usuarioId);
    expect(await tokens.consumir(antigo.hash)).toBeNull();
  });

  it('a tabela guarda só o hash, nunca o valor do token', async () => {
    const usuarioId = await criarUsuario();
    const token = await novoToken(usuarioId);
    const r = await db.query('SELECT token_hash FROM contas.tokens_recuperacao_senha WHERE usuario_id = $1', [usuarioId]);
    expect(r.rows).toEqual([{ token_hash: token.hash }]);
  });
});
