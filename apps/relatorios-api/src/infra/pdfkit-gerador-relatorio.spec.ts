import { textoDoPdf, pngMinimo } from '../aplicacao/testes/pdf';
import { DadosRelatorio } from '../dominio/relatorio';
import { PdfKitGeradorRelatorio } from './pdfkit-gerador-relatorio';

const MANIFESTO = 'c0ffee'.repeat(10) + 'beef';
const HASH_ARQUIVO = 'd'.repeat(64);

function dados(extra: Partial<DadosRelatorio> = {}): DadosRelatorio {
  return {
    registroId: '11111111-2222-3333-4444-555555555555',
    url: 'https://exemplo.com/post/123',
    titulo: 'Post ofensivo',
    modo: 'TELA',
    inicio: new Date('2026-11-12T13:00:00Z'),
    fim: new Date('2026-11-12T13:01:10Z'),
    duracaoSegundos: 70,
    carimbo: { fonte: 'FREETSA', horario: new Date('2026-11-12T13:01:11Z') },
    carimboSemTerceiro: false,
    manifestoSha256: MANIFESTO,
    arquivos: [
      { nome: 'tela-1.png', tipo: 'TELA', sha256: HASH_ARQUIVO, tamanhoBytes: 245_760 },
      { nome: 'rede.har', tipo: 'HAR', sha256: 'e'.repeat(64), tamanhoBytes: 2 * 1024 * 1024 },
    ],
    geradoEm: new Date('2026-11-12T14:00:00Z'),
    ...extra,
  };
}

describe('PdfKitGeradorRelatorio (REQ14)', () => {
  const gerador = new PdfKitGeradorRelatorio();

  it('gera um PDF (começa com %PDF)', async () => {
    const pdf = await gerador.gerar(dados());
    expect(pdf.subarray(0, 4).toString('latin1')).toBe('%PDF');
  });

  it('traz os mesmos dados da tela de detalhe', async () => {
    const texto = await textoDoPdf(await gerador.gerar(dados()));
    expect(texto).toContain(MANIFESTO);
    expect(texto).toContain(HASH_ARQUIVO);
    expect(texto).toContain('https://exemplo.com/post/123');
    expect(texto).toContain('Post ofensivo');
    expect(texto).toContain('Captura de tela');
    expect(texto).toContain('12/11/2026, 10:00:00'); // início em horário de Brasília
    expect(texto).toContain('1 min 10 s');
    expect(texto).toContain('FreeTSA (RFC 3161)');
    expect(texto).toContain('tela-1.png');
    expect(texto).toContain('240 KB');
    expect(texto).toContain('2 MB');
  });

  it('mostra o aviso em destaque só quando o carimbo é do relógio local', async () => {
    const comTsa = await textoDoPdf(await gerador.gerar(dados()));
    expect(comTsa).not.toContain('hora local');

    const local = await textoDoPdf(
      await gerador.gerar(dados({ carimbo: { fonte: 'RELOGIO_LOCAL', horario: new Date() }, carimboSemTerceiro: true })),
    );
    expect(local).toContain('ATENÇÃO: evidência selada com hora local');
    expect(local).toContain('Relógio local do servidor');
  });

  it('embute a miniatura quando recebe um PNG, e ignora formatos que não sabe ler', async () => {
    const sem = await gerador.gerar(dados());
    const com = await gerador.gerar(dados({ miniatura: pngMinimo() }));
    expect(com.toString('latin1')).toContain('/Subtype /Image');
    expect(sem.toString('latin1')).not.toContain('/Subtype /Image');

    const lixo = await gerador.gerar(dados({ miniatura: Buffer.from('não é imagem') }));
    expect(lixo.subarray(0, 4).toString('latin1')).toBe('%PDF');
  });

  it('não quebra com títulos fora do alfabeto latino nem com muitos arquivos', async () => {
    const arquivos = Array.from({ length: 60 }, (_, i) => ({ nome: `tela-${i}.png`, tipo: 'TELA', sha256: HASH_ARQUIVO, tamanhoBytes: 10 }));
    const pdf = await gerador.gerar(dados({ titulo: 'Post 🔥 漢字', arquivos }));
    const texto = await textoDoPdf(pdf);
    expect(texto).toContain('tela-59.png');
    expect(texto).toMatch(/Página 1 de [2-9]/);
  });
});
