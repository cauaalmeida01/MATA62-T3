import { Inject, Injectable } from '@nestjs/common';
import { Readable } from 'node:stream';
import { RecursoNaoEncontrado } from '@app/compartilhado';
import { ARMAZENAMENTO_EVIDENCIA, EVIDENCIA_REPOSITORY, IArmazenamentoEvidencia, IEvidenciaRepository } from '../dominio';

export interface ArquivoEvidenciaRecuperado {
  conteudo: Readable;
  mimeType: string;
  nome: string;
}

/** Resolve os metadados e recupera do storage um arquivo pertencente à solicitação. */
@Injectable()
export class ObterArquivoEvidenciaUseCase {
  constructor(
    @Inject(EVIDENCIA_REPOSITORY) private readonly repositorio: IEvidenciaRepository,
    @Inject(ARMAZENAMENTO_EVIDENCIA) private readonly armazenamento: IArmazenamentoEvidencia,
  ) {}

  async executar(solicitacaoId: string, nome: string): Promise<ArquivoEvidenciaRecuperado> {
    const evidencia = await this.repositorio.buscarPorSolicitacao(solicitacaoId);
    if (!evidencia) throw new RecursoNaoEncontrado('Evidência não encontrada');

    let chave: string;
    let mimeType = 'application/octet-stream';
    if (nome === 'manifesto.json') {
      chave = `evidencias/${evidencia.pacote.evidenciaId}/manifesto.json`;
      mimeType = 'application/json';
    } else if (nome === 'carimbo.tst') {
      if (evidencia.pacote.carimbo.fonte !== 'FREETSA' || !evidencia.pacote.carimbo.tokenBase64) {
        throw new RecursoNaoEncontrado('Carimbo RFC 3161 indisponível');
      }
      chave = `evidencias/${evidencia.pacote.evidenciaId}/carimbo.tst`;
      mimeType = 'application/timestamp-token';
    } else {
      const arquivo = evidencia.pacote.arquivos.find((item) => item.nome === nome);
      if (!arquivo) throw new RecursoNaoEncontrado('Arquivo não encontrado');
      chave = arquivo.chave;
      mimeType = ({ TELA: 'image/png', VIDEO: 'video/webm', HAR: 'application/json', HTML: 'text/html' } as Record<string, string>)[arquivo.tipo] ?? mimeType;
    }

    return { conteudo: await this.armazenamento.obter(chave), mimeType, nome };
  }
}
