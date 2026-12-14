import { timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  NotFoundException,
  Body,
  Controller,
  Headers,
  Get,
  Param,
  ParseUUIDPipe,
  StreamableFile,
  Post,
  UploadedFiles,
  UseInterceptors,
  Inject,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AcessoNegado } from '@app/compartilhado';
import { limiteUploadEvidenciaBytes, MetadadosEvidencia } from '../dominio';
import { SelarEvidenciaUseCase } from '../aplicacao/selar-evidencia.use-case';
import { ARMAZENAMENTO_EVIDENCIA, EVIDENCIA_REPOSITORY, IArmazenamentoEvidencia, IEvidenciaRepository } from '../dominio';

interface ArquivoMultipart {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

@Controller('internal/evidencias')
export class EvidenciasController {
  constructor(
    private readonly selar: SelarEvidenciaUseCase,
    @Inject(EVIDENCIA_REPOSITORY) private readonly repositorio: IEvidenciaRepository,
    @Inject(ARMAZENAMENTO_EVIDENCIA) private readonly armazenamento: IArmazenamentoEvidencia,
  ) {}

  @Post()
  @UseInterceptors(FilesInterceptor('arquivos', 10, {
    limits: { files: 10, fileSize: limiteUploadEvidenciaBytes(), fieldSize: 64 * 1024 },
  }))
  async criar(
    @Headers('x-internal-api-key') chaveRecebida: string | undefined,
    @Body('metadados') metadadosJson: string,
    @UploadedFiles() arquivos: ArquivoMultipart[],
  ) {
    this.validarChaveInterna(chaveRecebida);
    if (typeof metadadosJson !== 'string') {
      throw new BadRequestException('Campo metadados em JSON é obrigatório');
    }
    let metadados: MetadadosEvidencia;
    try {
      const parsed: unknown = JSON.parse(metadadosJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('JSON inválido');
      metadados = parsed as MetadadosEvidencia;
    } catch {
      throw new BadRequestException('Campo metadados deve conter um objeto JSON válido');
    }
    return this.selar.executar(metadados, (arquivos ?? []).map((arquivo) => ({
      nome: arquivo.originalname,
      mimeType: arquivo.mimetype,
      conteudo: arquivo.buffer,
    })));
  }


  @Get(':solicitacaoId/arquivos/:nome')
  async obterArquivo(
    @Headers('x-internal-api-key') chaveRecebida: string | undefined,
    @Param('solicitacaoId', new ParseUUIDPipe()) solicitacaoId: string,
    @Param('nome') nome: string,
  ) {
    this.validarChaveInterna(chaveRecebida);
    const evidencia = await this.repositorio.buscarPorSolicitacao(solicitacaoId);
    if (!evidencia) throw new NotFoundException('Evidência não encontrada');
    let chave: string;
    let mimeType = 'application/octet-stream';
    if (nome === 'manifesto.json') {
      chave = `evidencias/${evidencia.pacote.evidenciaId}/manifesto.json`;
      mimeType = 'application/json';
    } else if (nome === 'carimbo.tsr') {
      if (!evidencia.pacote.carimbo.tokenBase64) throw new NotFoundException('Carimbo RFC 3161 indisponível');
      chave = `evidencias/${evidencia.pacote.evidenciaId}/carimbo.tst`;
      mimeType = 'application/timestamp-token';
    } else {
      const arquivo = evidencia.pacote.arquivos.find((item) => item.nome === nome);
      if (!arquivo) throw new NotFoundException('Arquivo não encontrado');
      chave = arquivo.chave;
    }
    const conteudo = await this.armazenamento.obter(chave);
    return new StreamableFile(conteudo, { type: mimeType, disposition: `attachment; filename="${nome}"` });
  }

  private validarChaveInterna(chaveRecebida: string | undefined): void {
    const chaveCorreta = process.env.EVIDENCIA_INTERNAL_KEY;
    if (!chaveCorreta) throw new Error('EVIDENCIA_INTERNAL_KEY não configurada');
    const recebido = Buffer.from(chaveRecebida ?? '', 'utf8');
    const esperado = Buffer.from(chaveCorreta, 'utf8');
    if (recebido.length !== esperado.length || !timingSafeEqual(recebido, esperado)) {
      throw new AcessoNegado('Acesso interno não autorizado');
    }
  }
}
