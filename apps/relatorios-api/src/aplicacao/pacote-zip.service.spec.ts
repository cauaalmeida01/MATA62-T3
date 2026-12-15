import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { DadosRegistro } from '../dominio/registro';
import { IEvidenciaArquivosClient } from '../dominio/portas';
import { PacoteZipService } from './pacote-zip.service';

const conteudoArquivo = Buffer.from('conteudo original da evidencia');
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const manifesto = Buffer.from(JSON.stringify({ arquivos: [{ nome: 'captura.html', sha256: sha256(conteudoArquivo) }] }));

function registro(): DadosRegistro {
  return {
    id: 'registro-id', solicitacaoId: '11111111-1111-4111-8111-111111111111',
    userId: '22222222-2222-4222-8222-222222222222', reservaId: 'reserva-id',
    url: 'https://exemplo.org', titulo: 'Evidência', modo: 'TELA', inicio: new Date('2026-12-01T10:00:00Z'),
    fim: new Date('2026-12-01T10:01:00Z'), evidenciaId: 'evidencia-id', manifestoSha256: sha256(manifesto),
    carimbo: { fonte: 'RELOGIO_LOCAL', horario: new Date('2026-12-01T10:01:01Z') },
    arquivos: [{ nome: 'captura.html', tipo: 'HTML', sha256: sha256(conteudoArquivo), tamanhoBytes: conteudoArquivo.length, chave: 'nao-usada-pelo-client' }],
    criadoEm: new Date('2026-12-01T10:02:00Z'),
  };
}

describe('PacoteZipService', () => {
  it('gera ZIP com arquivo original e manifesto cujos hashes conferem', async () => {
    const cliente: jest.Mocked<IEvidenciaArquivosClient> = {
      obterArquivo: jest.fn(async (_solicitacaoId, nome) => Readable.from(nome === 'manifesto.json' ? manifesto : conteudoArquivo)),
    };
    const service = new PacoteZipService(cliente);
    const resposta = new PassThrough() as PassThrough & { status: jest.Mock; setHeader: jest.Mock; headersSent: boolean };
    resposta.status = jest.fn().mockReturnThis();
    resposta.setHeader = jest.fn();
    resposta.headersSent = false;
    const partes: Buffer[] = [];
    resposta.on('data', (parte: Buffer) => partes.push(Buffer.from(parte)));
    const terminou = new Promise<void>((resolve, reject) => { resposta.once('finish', resolve); resposta.once('error', reject); });

    await service.transmitir(registro(), resposta as any);
    await terminou;

    const dir = mkdtempSync(join(tmpdir(), 'veridit-zip-'));
    try {
      const arquivoZip = join(dir, 'pacote.zip');
      writeFileSync(arquivoZip, Buffer.concat(partes));
      const originalExtraido = execFileSync('unzip', ['-p', arquivoZip, 'arquivos/captura.html']);
      const manifestoExtraido = execFileSync('unzip', ['-p', arquivoZip, 'manifesto.json']);
      const manifestoJson = JSON.parse(manifestoExtraido.toString('utf8'));
      expect(sha256(originalExtraido)).toBe(manifestoJson.arquivos[0].sha256);
      expect(cliente.obterArquivo).toHaveBeenNthCalledWith(1, registro().solicitacaoId, 'captura.html');
      expect(cliente.obterArquivo).toHaveBeenNthCalledWith(2, registro().solicitacaoId, 'manifesto.json');
      const leiaMe = execFileSync('unzip', ['-p', arquivoZip, 'LEIA-ME.txt']).toString('utf8');
      expect(leiaMe).toContain(
        'openssl ts -verify -token_in -in carimbo.tst -data manifesto.json -CAfile cacert.pem -untrusted tsa.crt',
      );
      expect(leiaMe).toContain('.\\arquivos\\NOME_DO_ARQUIVO');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
