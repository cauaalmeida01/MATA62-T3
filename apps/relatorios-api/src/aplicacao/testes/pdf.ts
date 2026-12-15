import { deflateSync } from 'node:zlib';

// pdfjs-dist (o leitor de PDF do Firefox) só nos testes: extrai o texto para conferir o conteúdo.
// A build legacy é CommonJS e roda no Node sem configuração extra no Jest.
// Ao carregar, ele avisa que falta o módulo opcional "canvas" (só serve para desenhar páginas);
// esse aviso é escondido para não sujar a saída dos testes.
const pdfjs = (() => {
  const log = console.log;
  console.log = (...args: unknown[]) => {
    if (!String(args[0]).includes('Cannot polyfill')) log(...args);
  };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('pdfjs-dist/legacy/build/pdf.js');
  } finally {
    console.log = log;
  }
})();

/** Texto do PDF (todas as páginas) sem quebras e espaços extras, para buscar hashes e frases. */
export async function textoDoPdf(pdf: Buffer): Promise<string> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), isEvalSupported: false, verbosity: 0 }).promise;
  const partes: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const conteudo = await (await doc.getPage(i)).getTextContent();
    partes.push(conteudo.items.map((item: { str?: string }) => item.str ?? '').join(' '));
  }
  await doc.destroy();
  return partes.join(' ').replace(/\s+/g, ' ');
}

/** PNG válido de 2x2 pixels, para testar a miniatura sem arquivo de fixture. */
export function pngMinimo(): Buffer {
  const crcTabela = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const byte of b) c = crcTabela[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const bloco = (tipo: string, dados: Buffer) => {
    const tamanho = Buffer.alloc(4);
    tamanho.writeUInt32BE(dados.length);
    const corpo = Buffer.concat([Buffer.from(tipo, 'ascii'), dados]);
    const soma = Buffer.alloc(4);
    soma.writeUInt32BE(crc(corpo));
    return Buffer.concat([tamanho, corpo, soma]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8; // 8 bits por canal
  ihdr[9] = 2; // RGB
  const linhas = Buffer.from([0, 255, 0, 0, 0, 0, 255, 0, 0, 255, 0, 255, 255, 255]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(linhas)),
    bloco('IEND', Buffer.alloc(0)),
  ]);
}
