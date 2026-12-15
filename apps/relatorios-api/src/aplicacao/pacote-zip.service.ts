import { Inject, Injectable } from '@nestjs/common';
import { Response } from 'express';
import archiver = require('archiver');
import { DadosRegistro } from '../dominio/registro';
import { EVIDENCIA_ARQUIVOS_CLIENT, IEvidenciaArquivosClient } from '../dominio/portas';

/** Monta e transmite o pacote de preservação usando somente a porta do serviço de evidências. */
@Injectable()
export class PacoteZipService {
  constructor(@Inject(EVIDENCIA_ARQUIVOS_CLIENT) private readonly arquivos: IEvidenciaArquivosClient) {}

  async transmitir(registro: DadosRegistro, resposta: Response): Promise<void> {
    resposta.status(200);
    resposta.setHeader('Content-Type', 'application/zip');
    resposta.setHeader('Content-Disposition', `attachment; filename="veridit-${registro.id}.zip"`);
    const zip = archiver('zip', { zlib: { level: 9 } });
    zip.on('warning', (erro) => resposta.destroy(erro));
    zip.on('error', (erro) => resposta.destroy(erro));
    zip.pipe(resposta);

    try {
      for (const arquivo of registro.arquivos) {
        zip.append(await this.arquivos.obterArquivo(registro.solicitacaoId, arquivo.nome), { name: `arquivos/${arquivo.nome}` });
      }
      zip.append(await this.arquivos.obterArquivo(registro.solicitacaoId, 'manifesto.json'), { name: 'manifesto.json' });
      if (registro.carimbo.fonte === 'FREETSA') {
        zip.append(await this.arquivos.obterArquivo(registro.solicitacaoId, 'carimbo.tst'), { name: 'carimbo.tst' });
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
- carimbo.tst: token RFC 3161 (CMS/DER), quando a fonte do carimbo foi FREETSA.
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
O arquivo carimbo.tst contém o token CMS/DER emitido pela autoridade de carimbo.
Baixe cacert.pem e tsa.crt de https://freetsa.org/files/ e execute, na pasta do ZIP extraído:
   openssl ts -verify -token_in -in carimbo.tst -data manifesto.json -CAfile cacert.pem -untrusted tsa.crt
O resultado esperado é "Verification: OK". O -token_in é necessário porque o arquivo contém só o
token (TimeStampToken), e não a resposta completa da autoridade.
A validação depende de uma cadeia de certificados confiável; a presença do arquivo, isoladamente,
não comprova a validade do carimbo.

Se a fonte do carimbo exibida no registro for RELOGIO_LOCAL, não existe token de terceiro:
o horário foi registrado pelo relógio do servidor e não possui validação RFC 3161.
`;
