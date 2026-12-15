import { Injectable } from '@nestjs/common';
import PDFDocument = require('pdfkit');
import { IGeradorRelatorio } from '../dominio/portas';
import { DadosRelatorio } from '../dominio/relatorio';

/**
 * Adaptador do IGeradorRelatorio com PDFKit (REQ14).
 * É o único arquivo que conhece a biblioteca de PDF: trocar por outra
 * (ou gerar HTML) é criar outro adaptador e mudar uma linha no app.module.ts (DIP + OCP).
 *
 * O conteúdo segue a tela de detalhe (REQ13): mesmos dados, mesmos hashes, mesmos textos.
 */

const COR = { texto: '#1f2937', apagado: '#6b7280', borda: '#d1d5db', marinho: '#1e3a5f', alerta: '#b45309', alertaFundo: '#fef3c7', sucesso: '#047857', sucessoFundo: '#d1fae5' };
const MARGEM = 50;

const TIPOS_ARQUIVO: Record<string, string> = {
  TELA: 'Imagem',
  VIDEO: 'Vídeo (WebM)',
  HAR: 'Tráfego de rede (HAR)',
  HTML: 'HTML',
  MANIFESTO: 'Manifesto',
};
const MODOS: Record<string, string> = { TELA: 'Captura de tela', VIDEO: 'Gravação em vídeo' };

const DATA = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'America/Sao_Paulo' });
const NUM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const data = (d: Date) => `${DATA.format(d)} (horário de Brasília)`;
const duracao = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`);
const tamanho = (b: number) => (b < 1024 * 1024 ? `${NUM.format(b / 1024)} KB` : `${NUM.format(b / 1024 / 1024)} MB`);
const carimbo = (fonte: string) => (fonte === 'FREETSA' ? 'FreeTSA (RFC 3161)' : 'Relógio local do servidor');

/**
 * As fontes padrão do PDF (Helvetica, Courier) só têm o alfabeto latino.
 * Caracteres de fora (emoji, ideogramas) num título viram "?" em vez de lixo.
 */
const latino = (texto: string) => texto.replace(/[^\x20-\x7e\xa0-\xff\n]/g, '?');

@Injectable()
export class PdfKitGeradorRelatorio implements IGeradorRelatorio {
  readonly tipoConteudo = 'application/pdf';
  readonly extensao = 'pdf';

  gerar(dados: DadosRelatorio): Promise<Buffer> {
    return new Promise((resolver, rejeitar) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: MARGEM,
        bufferPages: true,
        info: { Title: `Relatório do registro ${dados.registroId}`, Author: 'Veridit', Producer: 'Veridit', CreationDate: dados.geradoEm },
      });
      const partes: Buffer[] = [];
      doc.on('data', (p: Buffer) => partes.push(p));
      doc.on('end', () => resolver(Buffer.concat(partes)));
      doc.on('error', rejeitar);

      try {
        this.cabecalho(doc, dados);
        if (dados.carimboSemTerceiro) this.avisoRelogioLocal(doc);
        this.informacoes(doc, dados);
        this.selagem(doc, dados);
        this.tabelaArquivos(doc, dados);
        this.rodapes(doc, dados);
        doc.end();
      } catch (erro) {
        rejeitar(erro);
      }
    });
  }

  private largura(doc: PDFKit.PDFDocument) {
    return doc.page.width - 2 * MARGEM;
  }

  private cabecalho(doc: PDFKit.PDFDocument, d: DadosRelatorio) {
    doc.fillColor(COR.marinho).font('Helvetica-Bold').fontSize(18).text('Veridit · Relatório de registro');
    doc.moveDown(0.2).fillColor(COR.apagado).font('Helvetica').fontSize(9).text(`ID do registro: ${d.registroId}`);
    doc.moveDown(0.6);
    doc.fillColor(COR.texto).font('Helvetica-Bold').fontSize(14).text(latino(d.titulo || 'Sem título'));
    doc.moveDown(0.8);
  }

  /** Aviso em destaque: a hora não tem atestado de um terceiro. */
  private avisoRelogioLocal(doc: PDFKit.PDFDocument) {
    const x = MARGEM;
    const y = doc.y;
    const largura = this.largura(doc);
    const titulo = 'ATENÇÃO: evidência selada com hora local';
    const texto =
      'A autoridade de carimbo do tempo não respondeu na hora da captura. A hora veio do relógio do servidor, sem o atestado de um terceiro.';
    doc.font('Helvetica').fontSize(9.5);
    const altura = 16 + 14 + doc.heightOfString(texto, { width: largura - 24 }) + 12;

    doc.save().rect(x, y, largura, altura).fill(COR.alertaFundo).restore();
    doc.save().rect(x, y, 4, altura).fill(COR.alerta).restore();
    doc.fillColor(COR.alerta).font('Helvetica-Bold').fontSize(11).text(titulo, x + 14, y + 10, { width: largura - 24 });
    doc.fillColor(COR.texto).font('Helvetica').fontSize(9.5).text(texto, x + 14, doc.y + 3, { width: largura - 24 });
    doc.x = MARGEM;
    doc.y = y + altura + 14;
  }

  private secao(doc: PDFKit.PDFDocument, titulo: string) {
    if (doc.y > doc.page.height - MARGEM - 80) doc.addPage();
    doc.x = MARGEM;
    doc.fillColor(COR.marinho).font('Helvetica-Bold').fontSize(12).text(titulo);
    const y = doc.y + 2;
    doc.save().moveTo(MARGEM, y).lineTo(MARGEM + this.largura(doc), y).lineWidth(0.5).strokeColor(COR.borda).stroke().restore();
    doc.y = y + 8;
  }

  private campo(doc: PDFKit.PDFDocument, termo: string, valor: string, opcoes: { mono?: boolean; largura?: number } = {}) {
    const x = MARGEM;
    const y = doc.y;
    const larguraValor = (opcoes.largura ?? this.largura(doc)) - 120;
    doc.fillColor(COR.apagado).font('Helvetica').fontSize(9.5).text(termo, x, y, { width: 115 });
    doc
      .fillColor(COR.texto)
      .font(opcoes.mono ? 'Courier' : 'Helvetica-Bold')
      .fontSize(opcoes.mono ? 8.5 : 9.5)
      .text(valor, x + 120, y, { width: larguraValor });
    doc.x = MARGEM;
    doc.moveDown(0.45);
  }

  private informacoes(doc: PDFKit.PDFDocument, d: DadosRelatorio) {
    this.secao(doc, 'Informações');
    const topo = doc.y;
    const temMiniatura = this.cabeMiniatura(d.miniatura);
    const larguraCampos = temMiniatura ? this.largura(doc) - 170 : this.largura(doc);

    this.campo(doc, 'Site navegado', latino(d.url), { largura: larguraCampos });
    this.campo(doc, 'Título', latino(d.titulo || 'Sem título'), { largura: larguraCampos });
    this.campo(doc, 'Modo', MODOS[d.modo] ?? d.modo, { largura: larguraCampos });
    this.campo(doc, 'Início', data(d.inicio), { largura: larguraCampos });
    this.campo(doc, 'Fim', data(d.fim), { largura: larguraCampos });
    this.campo(doc, 'Duração', duracao(d.duracaoSegundos), { largura: larguraCampos });
    const fimCampos = doc.y;

    let fimMiniatura = topo;
    if (temMiniatura && d.miniatura) {
      const x = MARGEM + this.largura(doc) - 160;
      try {
        doc.image(d.miniatura, x, topo, { fit: [160, 120], align: 'center', valign: 'center' });
        doc.save().rect(x, topo, 160, 120).lineWidth(0.5).strokeColor(COR.borda).stroke().restore();
        doc.fillColor(COR.apagado).font('Helvetica').fontSize(7.5).text('Miniatura do screenshot', x, topo + 124, { width: 160, align: 'center' });
        fimMiniatura = doc.y;
      } catch {
        /* imagem num formato que o PDFKit não lê: segue sem miniatura */
      }
    }
    doc.x = MARGEM;
    doc.y = Math.max(fimCampos, fimMiniatura) + 10;
  }

  /** O PDFKit só embute PNG e JPEG. */
  private cabeMiniatura(imagem?: Buffer): boolean {
    if (!imagem || imagem.length < 4) return false;
    const png = imagem[0] === 0x89 && imagem[1] === 0x50 && imagem[2] === 0x4e && imagem[3] === 0x47;
    const jpeg = imagem[0] === 0xff && imagem[1] === 0xd8;
    return png || jpeg;
  }

  private selagem(doc: PDFKit.PDFDocument, d: DadosRelatorio) {
    this.secao(doc, 'Selagem');
    this.campo(doc, 'Carimbo do tempo', carimbo(d.carimbo.fonte));
    this.campo(doc, 'Horário do carimbo', data(d.carimbo.horario));
    this.campo(doc, 'Hash do manifesto', d.manifestoSha256, { mono: true });
    doc
      .fillColor(COR.apagado)
      .font('Helvetica')
      .fontSize(8.5)
      .text('Qualquer alteração em um dos arquivos muda o seu hash e deixa de conferir com o manifesto (SHA-256).', MARGEM, doc.y, {
        width: this.largura(doc),
      });
    doc.moveDown(1);
  }

  private tabelaArquivos(doc: PDFKit.PDFDocument, d: DadosRelatorio) {
    this.secao(doc, `Arquivos (${d.arquivos.length})`);
    const largura = this.largura(doc);
    const col = { nome: MARGEM + 8, tipo: MARGEM + 270, tamanho: MARGEM + largura - 80 };

    const cabecalhoTabela = () => {
      const y = doc.y;
      doc.save().rect(MARGEM, y, largura, 18).fill('#f3f4f6').restore();
      doc.fillColor(COR.texto).font('Helvetica-Bold').fontSize(8.5);
      doc.text('Nome do arquivo gerado', col.nome, y + 5, { width: 255, lineBreak: false });
      doc.text('Tipo', col.tipo, y + 5, { width: 140, lineBreak: false });
      doc.text('Tamanho', col.tamanho, y + 5, { width: 72, align: 'right', lineBreak: false });
      doc.y = y + 24;
    };
    cabecalhoTabela();

    for (const a of d.arquivos) {
      doc.font('Helvetica-Bold').fontSize(9);
      const alturaNome = doc.heightOfString(latino(a.nome), { width: 255 });
      const altura = alturaNome + 22;
      if (doc.y + altura > doc.page.height - MARGEM - 20) {
        doc.addPage();
        cabecalhoTabela();
      }
      const y = doc.y;
      doc.fillColor(COR.texto).font('Helvetica-Bold').fontSize(9).text(latino(a.nome), col.nome, y, { width: 255 });
      doc.fillColor(COR.apagado).font('Helvetica').fontSize(9).text(TIPOS_ARQUIVO[a.tipo] ?? a.tipo, col.tipo, y, { width: 140, lineBreak: false });
      doc.text(tamanho(a.tamanhoBytes), col.tamanho, y, { width: 72, align: 'right', lineBreak: false });
      // Hash inteiro numa linha só, em fonte fixa, para dar para conferir e copiar.
      doc.fillColor(COR.texto).font('Courier').fontSize(8).text(`SHA-256: ${a.sha256}`, col.nome, y + alturaNome + 3, { lineBreak: false });
      const fim = y + altura;
      doc.save().moveTo(MARGEM, fim - 5).lineTo(MARGEM + largura, fim - 5).lineWidth(0.4).strokeColor(COR.borda).stroke().restore();
      doc.y = fim;
    }
    doc.x = MARGEM;
  }

  private rodapes(doc: PDFKit.PDFDocument, d: DadosRelatorio) {
    const paginas = doc.bufferedPageRange();
    for (let i = 0; i < paginas.count; i++) {
      doc.switchToPage(paginas.start + i);
      const y = doc.page.height - MARGEM + 15;
      // Sem margem inferior durante o rodapé, senão o PDFKit cria uma página nova.
      const margemInferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .fillColor(COR.apagado)
        .font('Helvetica')
        .fontSize(7.5)
        .text(`Gerado em ${data(d.geradoEm)} · Registro ${d.registroId}`, MARGEM, y, { width: this.largura(doc) - 60, lineBreak: false });
      doc.text(`Página ${i + 1} de ${paginas.count}`, MARGEM, y, { width: this.largura(doc), align: 'right', lineBreak: false });
      doc.page.margins.bottom = margemInferior;
    }
  }
}
