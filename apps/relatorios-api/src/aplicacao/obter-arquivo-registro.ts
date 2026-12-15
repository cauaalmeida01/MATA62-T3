import { Inject, Injectable } from '@nestjs/common';
import { Readable } from 'node:stream';
import { ArquivoNaoEncontrado } from '../dominio/erros';
import { EVIDENCIA_ARQUIVOS_CLIENT, IEvidenciaArquivosClient, REGISTRO_REPOSITORIO, RegistroRepositorio } from '../dominio/portas';
import { buscarRegistroDoUsuario } from './consultar-registros';

export interface ArquivoDoRegistro {
  conteudo: Readable;
  tipoConteudo: string;
  nome: string;
}

const TIPOS_CONTEUDO: Record<string, string> = {
  VIDEO: 'video/webm',
  TELA: 'image/png',
  HAR: 'application/json',
  HTML: 'text/html',
};

/**
 * Um arquivo da evidência, para o detalhe do registro mostrar (REQ13): o vídeo e o screenshot.
 *
 * Só entrega nomes que estão em registro.arquivos. A evidencia-api também responde por
 * manifesto.json e carimbo.tst; esses saem apenas no pacote ZIP (REQ15).
 */
@Injectable()
export class ObterArquivoRegistro {
  constructor(
    @Inject(REGISTRO_REPOSITORIO) private readonly registros: RegistroRepositorio,
    @Inject(EVIDENCIA_ARQUIVOS_CLIENT) private readonly arquivos: IEvidenciaArquivosClient,
  ) {}

  async executar(id: string, userId: string, nome: string): Promise<ArquivoDoRegistro> {
    const registro = (await buscarRegistroDoUsuario(this.registros, id, userId)).paraDados();
    const arquivo = registro.arquivos.find((a) => a.nome === nome);
    if (!arquivo) throw new ArquivoNaoEncontrado();
    return {
      conteudo: await this.arquivos.obterArquivo(registro.solicitacaoId, arquivo.nome),
      tipoConteudo: TIPOS_CONTEUDO[arquivo.tipo] ?? 'application/octet-stream',
      nome: arquivo.nome,
    };
  }
}
