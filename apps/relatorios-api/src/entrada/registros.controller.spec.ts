import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { assinarJwt, FiltroErrosDominio, ITokensRevogados, JwtAuthGuard, TOKENS_REVOGADOS } from '@app/compartilhado';
import { ConcluirRegistro } from '../aplicacao/concluir-registro';
import { PacoteZipService } from '../aplicacao/pacote-zip.service';
import { GerarRelatorioRegistro } from '../aplicacao/gerar-relatorio';
import { pngMinimo, textoDoPdf } from '../aplicacao/testes/pdf';
import { DetalharRegistro, ListarRegistros } from '../aplicacao/consultar-registros';
import { CreditosClientFalso, RegistroRepositorioEmMemoria } from '../aplicacao/testes/dubles';
import { ReservaJaLiberada } from '../dominio/erros';
import { CREDITOS_CLIENT, EVIDENCIA_ARQUIVOS_CLIENT, GERADOR_RELATORIO, REGISTRO_REPOSITORIO } from '../dominio/portas';
import { PdfKitGeradorRelatorio } from '../infra/pdfkit-gerador-relatorio';
import { Readable } from 'node:stream';
import { ConclusaoController, RegistrosController } from './registros.controller';

const SEGREDO = 'segredo-de-teste';
const HASH = 'b'.repeat(64);

const revogados = new Set<string>();
const tokensRevogados: ITokensRevogados = {
  async revogar(jti) {
    revogados.add(jti);
  },
  async estaRevogado(jti) {
    return revogados.has(jti);
  },
};

function token(sub: string, expiraEmSegundos = 3600, segredo = SEGREDO, jti: string = randomUUID()) {
  const agora = Math.floor(Date.now() / 1000);
  return assinarJwt({ sub, jti, tipo: 'COMUM', iat: agora, exp: agora + expiraEmSegundos }, segredo);
}

function conclusao(userId: string) {
  return {
    userId,
    reservaId: randomUUID(),
    url: 'https://exemplo.com/post',
    titulo: 'Post ofensivo',
    inicio: '2026-11-12T13:00:00.000Z',
    fim: '2026-11-12T13:01:10.000Z',
    pacote: {
      evidenciaId: randomUUID(),
      manifestoSha256: HASH,
      carimbo: { fonte: 'FREETSA', horario: '2026-11-12T13:01:11Z', tokenBase64: 'abc' },
      arquivos: [{ nome: 'tela-1.png', tipo: 'TELA', sha256: HASH, tamanhoBytes: 10, chave: 'evidencias/x/tela-1.png' }],
    },
  };
}

/** Testa a camada HTTP inteira (validação, guard, filtro de erros) com dublês no lugar do banco e da creditos-api. */
describe('Rotas da relatorios-api', () => {
  let app: INestApplication;
  let base: string;
  let creditos: CreditosClientFalso;
  const ana = randomUUID();
  const bia = randomUUID();

  beforeAll(() => {
    process.env.JWT_SECRET = SEGREDO;
  });

  beforeEach(async () => {
    creditos = new CreditosClientFalso();
    const modulo = await Test.createTestingModule({
      controllers: [RegistrosController, ConclusaoController],
      providers: [
        ConcluirRegistro,
        ListarRegistros,
        DetalharRegistro,
        { provide: PacoteZipService, useValue: { transmitir: jest.fn() } },
        GerarRelatorioRegistro,
        { provide: GERADOR_RELATORIO, useClass: PdfKitGeradorRelatorio },
        // Miniatura: a evidencia-api falsa devolve um PNG pequeno.
        { provide: EVIDENCIA_ARQUIVOS_CLIENT, useValue: { obterArquivo: async () => Readable.from([pngMinimo()]) } },
        JwtAuthGuard,
        { provide: REGISTRO_REPOSITORIO, useValue: new RegistroRepositorioEmMemoria() },
        { provide: CREDITOS_CLIENT, useValue: creditos },
        { provide: TOKENS_REVOGADOS, useValue: tokensRevogados },
      ],
    }).compile();

    app = modulo.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new FiltroErrosDominio());
    await app.listen(0);
    base = `${await app.getUrl()}/api`.replace('[::1]', 'localhost');
  });

  afterEach(() => app.close());

  const concluir = (solicitacaoId: string, corpo: object) =>
    fetch(`${base}/internal/registros/${solicitacaoId}/conclusao`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    });

  const get = (caminho: string, autorizacao?: string) =>
    fetch(`${base}${caminho}`, { headers: autorizacao ? { authorization: `Bearer ${autorizacao}` } : {} });

  it('conclusão: 201 na primeira chamada e 200 com o mesmo id na repetida', async () => {
    const solicitacaoId = randomUUID();
    const corpo = conclusao(ana);

    const primeira = await concluir(solicitacaoId, corpo);
    const segunda = await concluir(solicitacaoId, corpo);

    expect(primeira.status).toBe(201);
    expect(segunda.status).toBe(200);
    expect((await segunda.json()).registroId).toBe((await primeira.json()).registroId);
    expect(creditos.efetivadas).toEqual([corpo.reservaId]);
  });

  it('conclusão com modo: lista e detalhe devolvem o modo; sem modo, é deduzido; inválido dá 400', async () => {
    const video = await (await concluir(randomUUID(), { ...conclusao(ana), modo: 'VIDEO' })).json();
    const antiga = await (await concluir(randomUUID(), conclusao(ana))).json();

    expect((await (await get(`/registros/${video.registroId}`, token(ana))).json()).modo).toBe('VIDEO');
    expect((await (await get(`/registros/${antiga.registroId}`, token(ana))).json()).modo).toBe('TELA');
    const lista: { id: string; modo: string }[] = await (await get('/registros', token(ana))).json();
    expect(lista.find((r) => r.id === video.registroId)?.modo).toBe('VIDEO');

    expect((await concluir(randomUUID(), { ...conclusao(ana), modo: 'AUDIO' })).status).toBe(400);
  });

  it('conclusão com corpo inválido responde 400 DADOS_INVALIDOS', async () => {
    const resposta = await concluir(randomUUID(), { ...conclusao(ana), pacote: { arquivos: [] } });
    expect(resposta.status).toBe(400);
    expect((await resposta.json()).erro.codigo).toBe('DADOS_INVALIDOS');
  });

  it('conclusão com reserva já liberada responde 409 CONFLITO', async () => {
    creditos.erro = new ReservaJaLiberada('x');
    const resposta = await concluir(randomUUID(), conclusao(ana));
    expect(resposta.status).toBe(409);
    expect((await resposta.json()).erro.codigo).toBe('CONFLITO');
  });

  it('lista e detalha só os registros do dono do token', async () => {
    const { registroId } = await (await concluir(randomUUID(), conclusao(ana))).json();
    await concluir(randomUUID(), conclusao(bia));

    const lista = await (await get('/registros', token(ana))).json();
    expect(lista).toHaveLength(1);
    expect(lista[0].id).toBe(registroId);

    const detalhe = await get(`/registros/${registroId}`, token(ana));
    expect(detalhe.status).toBe(200);
    expect((await detalhe.json()).arquivos[0].sha256).toBe(HASH);

    const deOutro = await get(`/registros/${registroId}`, token(bia));
    expect(deOutro.status).toBe(404);

    const pacoteDeOutro = await get(`/registros/${registroId}/pacote.zip`, token(bia));
    expect(pacoteDeOutro.status).toBe(404);
  });

  describe('REQ14 — relatório em PDF', () => {
    it('o dono baixa um PDF (começa com %PDF) com o hash do manifesto e a miniatura', async () => {
      const { registroId } = await (await concluir(randomUUID(), conclusao(ana))).json();

      const resposta = await get(`/registros/${registroId}/relatorio.pdf`, token(ana));
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get('content-type')).toBe('application/pdf');
      expect(resposta.headers.get('content-disposition')).toBe(`attachment; filename="relatorio-${registroId}.pdf"`);
      expect(resposta.headers.get('cache-control')).toBe('no-store');

      const pdf = Buffer.from(await resposta.arrayBuffer());
      expect(pdf.subarray(0, 4).toString('latin1')).toBe('%PDF');
      expect(pdf.toString('latin1')).toContain('/Subtype /Image');
      const texto = await textoDoPdf(pdf);
      expect(texto).toContain(HASH);
      expect(texto).toContain('https://exemplo.com/post');
    });

    it('registro de outro usuário (ou inexistente) dá 404', async () => {
      const { registroId } = await (await concluir(randomUUID(), conclusao(ana))).json();

      const deOutro = await get(`/registros/${registroId}/relatorio.pdf`, token(bia));
      expect(deOutro.status).toBe(404);
      expect((await deOutro.json()).erro.codigo).toBe('NAO_ENCONTRADO');

      expect((await get(`/registros/${randomUUID()}/relatorio.pdf`, token(ana))).status).toBe(404);
    });

    it('sem token dá 403', async () => {
      const { registroId } = await (await concluir(randomUUID(), conclusao(ana))).json();
      expect((await get(`/registros/${registroId}/relatorio.pdf`)).status).toBe(403);
    });

    it('não traz dados pessoais do dono (privacidade)', async () => {
      const { registroId } = await (await concluir(randomUUID(), conclusao(ana))).json();
      const resposta = await get(`/registros/${registroId}/relatorio.pdf`, token(ana));
      const texto = await textoDoPdf(Buffer.from(await resposta.arrayBuffer()));
      expect(texto).not.toContain(ana);
      expect(texto).not.toMatch(/CPF|telefone/i);
    });
  });

  it.each([
    ['sem token', undefined],
    ['token expirado', token(randomUUID(), -10)],
    ['assinatura errada', token(randomUUID(), 3600, 'outro-segredo')],
  ])('rotas públicas recusam %s com 403 ACESSO_NEGADO', async (_, autorizacao) => {
    const resposta = await get('/registros', autorizacao);
    expect(resposta.status).toBe(403);
    expect((await resposta.json()).erro.codigo).toBe('ACESSO_NEGADO');
  });

  it('token revogado no logout (REQ04) não acessa os registros', async () => {
    const jti = randomUUID();
    const autorizacao = token(ana, 3600, SEGREDO, jti);
    expect((await get('/registros', autorizacao)).status).toBe(200);

    await tokensRevogados.revogar(jti, new Date(Date.now() + 3_600_000));

    expect((await get('/registros', autorizacao)).status).toBe(403);
  });
});
