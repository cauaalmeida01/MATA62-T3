import { Inject, Injectable } from '@nestjs/common';
import { Readable } from 'node:stream';
import { EVIDENCIA_ARQUIVOS_CLIENT_CONFIG, EvidenciaArquivosClientConfig, IEvidenciaArquivosClient } from '../dominio/portas';

@Injectable()
export class EvidenciaArquivosClientHttp implements IEvidenciaArquivosClient {
  constructor(@Inject(EVIDENCIA_ARQUIVOS_CLIENT_CONFIG) private readonly config: EvidenciaArquivosClientConfig) {}

  async obterArquivo(solicitacaoId: string, nome: string): Promise<Readable> {
    const base = this.config.baseUrl.replace(/\/$/, '');
    const url = `${base}/internal/evidencias/${encodeURIComponent(solicitacaoId)}/arquivos/${encodeURIComponent(nome)}`;
    const resposta = await fetch(url, {
      headers: { 'x-internal-api-key': this.config.chaveInterna },
      signal: AbortSignal.timeout(60000),
    });
    if (!resposta.ok) throw new Error(`Não foi possível recuperar ${nome} da evidencia-api (HTTP ${resposta.status})`);
    if (!resposta.body) throw new Error(`Resposta vazia ao recuperar ${nome}`);
    return Readable.fromWeb(resposta.body as any);
  }
}
