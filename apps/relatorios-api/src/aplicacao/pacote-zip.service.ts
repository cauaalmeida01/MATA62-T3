import { Injectable } from '@nestjs/common';
import { Response } from 'express';
import { Readable } from 'node:stream';
import archiver = require('archiver');
import { DadosRegistro } from '../dominio/registro';

/** Monta o pacote de preservação sem acessar diretamente o banco ou o storage de outro serviço. */
@Injectable()
export class PacoteZipService {
  async transmitir(registro: DadosRegistro, resposta: Response): Promise<void> {
    const base = (process.env.EVIDENCIA_URL ?? 'http://evidencia-api:3000/api').replace(/\/$/, '');
    const chave = process.env.EVIDENCIA_INTERNAL_KEY;
    if (!chave) throw new Error('EVIDENCIA_INTERNAL_KEY não configurada');

    resposta.status(200);
    resposta.setHeader('Content-Type', 'application/zip');
    resposta.setHeader('Content-Disposition', `attachment; filename="veridit-${registro.id}.zip"`);
    const zip = archiver('zip', { zlib: { level: 9 } });
    zip.on('warning', (erro) => resposta.destroy(erro));
    zip.on('error', (erro) => resposta.destroy(erro));
    zip.pipe(resposta);

    const obter = async (nome: string): Promise<Readable> => {
      const url = `${base}/internal/evidencias/${encodeURIComponent(registro.solicitacaoId)}/arquivos/${encodeURIComponent(nome)}`;
      const r = await fetch(url, {
        headers: { 'x-internal-api-key': chave },
        signal: AbortSignal.timeout(60000),
      });
      if (!r.ok) throw new Error(`Não foi possível recuperar ${nome} da evidencia-api (HTTP ${r.status})`);
      if (!r.body) throw new Error(`Resposta vazia ao recuperar ${nome}`);
      return Readable.fromWeb(r.body as any);
    };

    try {
      for (const arquivo of registro.arquivos) {
        zip.append(await obter(arquivo.nome), { name: `arquivos/${arquivo.nome}` });
      }
      const manifesto = await obter('manifesto.json');
      zip.append(manifesto, { name: 'manifesto.json' });
      if (registro.carimbo.fonte === 'FREETSA') {
        zip.append(await obter('carimbo.tsr'), { name: 'carimbo.tsr' });
      }
      zip.append(LEIA_ME, { name: 'LEIA-ME.txt' });
      await zip.finalize();
    } catch (erro) {
      zip.abort();
      if (!resposta.headersSent) throw erro;
      resposta.destroy(erro instanceof Error ? erro : new Error(String(erro)));
    }
  }
}

const LEIA_ME = `PACOTE DE EVIDÊNCIAS VERIDIT

Conteúdo:
- arquivos/: arquivos originais preservados na captura.
- manifesto.json: metadados e hashes SHA-256 dos arquivos.
- carimbo.tsr: token RFC 3161, quando a fonte do carimbo foi FREETSA.
- Este arquivo: instruções de conferência.

CONFERIR OS ARQUIVOS (Linux/macOS):
1. Extraia o ZIP.
2. Para cada arquivo listado em manifesto.json, execute:
   sha256sum "arquivos/NOME_DO_ARQUIVO"
3. Compare o hash calculado com o campo "sha256" correspondente no manifesto.

No Windows PowerShell:
   Get-FileHash .\\arquivos\\NOME_DO_ARQUIVO -Algorithm SHA256

CONFERIR O HASH DO MANIFESTO:
   sha256sum manifesto.json
Compare o resultado com o SHA-256 informado na tela de detalhes do registro.

VALIDAR O CARIMBO RFC 3161:
O token carimbo.tsr acompanha o manifesto e contém a resposta da autoridade de carimbo.
Para validar a assinatura e a cadeia de confiança, obtenha o certificado/CA confiável da autoridade
e execute (ajuste os caminhos conforme os certificados disponíveis):
   openssl ts -verify -data manifesto.json -in carimbo.tsr -CAfile tsa-ca.pem

A validação depende de uma cadeia de certificados confiável. A presença do arquivo, isoladamente,
não comprova a validade do carimbo.

Se a fonte do carimbo exibida no registro for RELOGIO_LOCAL, não existe token de terceiro:
o horário foi registrado pelo relógio do servidor e não possui validação RFC 3161.
`;
