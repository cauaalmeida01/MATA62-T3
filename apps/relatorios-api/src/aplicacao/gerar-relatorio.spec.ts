import { RegistroNaoEncontrado } from '../dominio/erros';
import { Readable } from 'node:stream';
import { IEvidenciaArquivosClient, IGeradorRelatorio } from '../dominio/portas';
import { Registro } from '../dominio/registro';
import { DadosRelatorio } from '../dominio/relatorio';
import { GerarRelatorioRegistro } from './gerar-relatorio';
import { novoRegistro, RegistroRepositorioEmMemoria } from './testes/dubles';

/** Dublê do gerador: guarda o que recebeu, sem PDF de verdade (o caso de uso não depende do PDFKit). */
class GeradorFalso implements IGeradorRelatorio {
  readonly tipoConteudo = 'application/pdf';
  readonly extensao = 'pdf';
  recebido?: DadosRelatorio;
  async gerar(dados: DadosRelatorio) {
    this.recebido = dados;
    return Buffer.from('%PDF-falso');
  }
}

/** Dublê da evidencia-api: a mesma porta que o pacote ZIP usa. */
class EvidenciaFalsa implements IEvidenciaArquivosClient {
  lidas: string[] = [];
  resposta: Buffer | Error = Buffer.from('png');
  async obterArquivo(solicitacaoId: string, nome: string) {
    this.lidas.push(`${solicitacaoId}/${nome}`);
    if (this.resposta instanceof Error) throw this.resposta;
    return Readable.from([this.resposta]);
  }
}

describe('GerarRelatorioRegistro (REQ14)', () => {
  let repositorio: RegistroRepositorioEmMemoria;
  let gerador: GeradorFalso;
  let leitor: EvidenciaFalsa;
  let caso: GerarRelatorioRegistro;
  let registro: Registro;

  beforeEach(async () => {
    repositorio = new RegistroRepositorioEmMemoria();
    gerador = new GeradorFalso();
    leitor = new EvidenciaFalsa();
    caso = new GerarRelatorioRegistro(repositorio, gerador, leitor);
    registro = await repositorio.salvar(Registro.criar(novoRegistro()));
  });

  it('gera o relatório do dono com nome de arquivo e tipo do gerador', async () => {
    const r = await caso.executar(registro.id, 'user-1');
    expect(r.conteudo.toString()).toBe('%PDF-falso');
    expect(r.tipoConteudo).toBe('application/pdf');
    expect(r.nomeArquivo).toBe(`relatorio-${registro.id}.pdf`);
  });

  it('registro de outro usuário: não encontrado, e nada é gerado', async () => {
    await expect(caso.executar(registro.id, 'user-2')).rejects.toBeInstanceOf(RegistroNaoEncontrado);
    await expect(caso.executar('nao-existe', 'user-1')).rejects.toBeInstanceOf(RegistroNaoEncontrado);
    expect(gerador.recebido).toBeUndefined();
    expect(leitor.lidas).toEqual([]);
  });

  it('o gerador não recebe dados do usuário nem chaves de armazenamento (privacidade)', async () => {
    await caso.executar(registro.id, 'user-1');
    const texto = JSON.stringify(gerador.recebido);
    expect(texto).not.toContain('user-1');
    expect(texto).not.toContain('res-1');
    expect(texto).not.toContain('evidencias/evi-1');
    expect(Object.keys(gerador.recebido!)).not.toEqual(expect.arrayContaining(['userId']));
  });

  it('lê a miniatura do primeiro screenshot', async () => {
    await caso.executar(registro.id, 'user-1');
    expect(leitor.lidas).toEqual(['sol-1/tela-1.png']);
    expect(gerador.recebido?.miniatura?.toString()).toBe('png');
    expect(gerador.recebido?.modo).toBe('TELA');
  });

  it('sem miniatura quando a evidencia-api falha (o relatório sai mesmo assim)', async () => {
    leitor.resposta = new Error('HTTP 404');
    const r = await caso.executar(registro.id, 'user-1');
    expect(r.conteudo.toString()).toBe('%PDF-falso');
    expect(gerador.recebido?.miniatura).toBeUndefined();
  });

  it('sem miniatura quando o screenshot passa do limite', async () => {
    leitor.resposta = Buffer.alloc(GerarRelatorioRegistro.LIMITE_MINIATURA_BYTES + 1);
    await caso.executar(registro.id, 'user-1');
    expect(gerador.recebido?.miniatura).toBeUndefined();
  });

  it('usa o modo guardado no registro, e não o que os arquivos sugerem', async () => {
    const video = await repositorio.salvar(Registro.criar(novoRegistro({ solicitacaoId: 'sol-modo', modo: 'VIDEO' })));
    await caso.executar(video.id, 'user-1');
    expect(gerador.recebido?.modo).toBe('VIDEO');
  });

  it('captura em vídeo: modo VIDEO e nenhuma miniatura pedida', async () => {
    const video = await repositorio.salvar(
      Registro.criar(
        novoRegistro({
          solicitacaoId: 'sol-2',
          arquivos: [{ nome: 'captura.webm', tipo: 'VIDEO', sha256: 'f'.repeat(64), tamanhoBytes: 10, chave: 'k/captura.webm' }],
        }),
      ),
    );
    await caso.executar(video.id, 'user-1');
    expect(gerador.recebido?.modo).toBe('VIDEO');
    expect(leitor.lidas).toEqual([]);
  });

  it('o aviso de relógio local acompanha a fonte do carimbo', async () => {
    const local = await repositorio.salvar(
      Registro.criar(novoRegistro({ solicitacaoId: 'sol-3', carimbo: { fonte: 'RELOGIO_LOCAL', horario: new Date() } })),
    );
    await caso.executar(local.id, 'user-1');
    expect(gerador.recebido?.carimboSemTerceiro).toBe(true);
  });
});
