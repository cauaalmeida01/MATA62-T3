import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard, UsuarioAtual } from '@app/compartilhado';
import { ConcluirRegistro } from '../aplicacao/concluir-registro';
import { DetalharRegistro, ListarRegistros } from '../aplicacao/consultar-registros';
import { DadosRegistro } from '../dominio/registro';
import { ConclusaoDto } from './conclusao.dto';
import { PacoteZipService } from '../aplicacao/pacote-zip.service';
import { ObterArquivoRegistro } from '../aplicacao/obter-arquivo-registro';
import { GerarRelatorioRegistro } from '../aplicacao/gerar-relatorio';

/**
 * Camada de entrada: só traduz HTTP <-> casos de uso (SRP).
 * Nenhuma regra de negócio aqui; os erros de domínio viram HTTP no filtro comum.
 */

/** Rotas públicas (passam pelo Nginx): REQ12, REQ13, REQ14 e REQ15. */
@Controller('registros')
@UseGuards(JwtAuthGuard)
export class RegistrosController {
  constructor(
    private readonly listar: ListarRegistros,
    private readonly detalhar: DetalharRegistro,
    private readonly pacoteZip: PacoteZipService,
    private readonly gerarRelatorio: GerarRelatorioRegistro,
    private readonly obterArquivo: ObterArquivoRegistro,
  ) {}

  @Get()
  async listarDoUsuario(@UsuarioAtual('id') userId: string) {
    const registros = await this.listar.executar(userId);
    return registros.map(resumo);
  }

  @Get(':id')
  async detalhe(@Param('id') id: string, @UsuarioAtual('id') userId: string) {
    return detalhe(await this.detalhar.executar(id, userId));
  }

  /** REQ14 — mesma checagem de dono do detalhe: registro de outro usuário dá 404. */
  @Get(':id/relatorio.pdf')
  @Header('Cache-Control', 'no-store')
  async baixarRelatorio(@Param('id') id: string, @UsuarioAtual('id') userId: string) {
    const relatorio = await this.gerarRelatorio.executar(id, userId);
    return new StreamableFile(relatorio.conteudo, {
      type: relatorio.tipoConteudo,
      disposition: `attachment; filename="${relatorio.nomeArquivo}"`,
      length: relatorio.conteudo.length,
    });
  }

  @Get(':id/pacote.zip')
  async baixarPacote(
    @Param('id') id: string,
    @UsuarioAtual('id') userId: string,
    @Res() resposta: Response,
  ) {
    const registro = await this.detalhar.executar(id, userId);
    await this.pacoteZip.transmitir(registro, resposta);
  }

  /** Vídeo e screenshot do detalhe (REQ13), em stream. */
  @Get(':id/arquivos/:nome')
  @Header('Cache-Control', 'no-store')
  async baixarArquivo(@Param('id') id: string, @Param('nome') nome: string, @UsuarioAtual('id') userId: string) {
    const arquivo = await this.obterArquivo.executar(id, userId, nome);
    return new StreamableFile(arquivo.conteudo, {
      type: arquivo.tipoConteudo,
      disposition: `inline; filename="${arquivo.nome}"`,
    });
  }
}

/** Rota interna (só entre serviços; o Nginx não expõe /api/internal): REQ11. */
@Controller('internal/registros')
export class ConclusaoController {
  constructor(private readonly concluir: ConcluirRegistro) {}

  @Post(':solicitacaoId/conclusao')
  @HttpCode(201)
  async concluirRegistro(
    @Param('solicitacaoId', new ParseUUIDPipe()) solicitacaoId: string,
    @Body() corpo: ConclusaoDto,
    @Res({ passthrough: true }) resposta: Response,
  ) {
    const resultado = await this.concluir.executar({
      solicitacaoId,
      userId: corpo.userId,
      reservaId: corpo.reservaId,
      url: corpo.url,
      titulo: corpo.titulo,
      modo: corpo.modo,
      inicio: new Date(corpo.inicio),
      fim: new Date(corpo.fim),
      evidenciaId: corpo.pacote.evidenciaId,
      manifestoSha256: corpo.pacote.manifestoSha256,
      carimbo: { fonte: corpo.pacote.carimbo.fonte, horario: new Date(corpo.pacote.carimbo.horario) },
      arquivos: corpo.pacote.arquivos.map((a) => ({ ...a })),
    });
    // Contrato: 201 quando cria; 200 com o mesmo registroId quando a chamada é repetida.
    if (!resultado.criado) resposta.status(200);
    return { registroId: resultado.registroId };
  }
}

function resumo(r: DadosRegistro) {
  return {
    id: r.id,
    url: r.url,
    titulo: r.titulo,
    modo: r.modo,
    inicio: r.inicio.toISOString(),
    fim: r.fim.toISOString(),
    carimbo: { fonte: r.carimbo.fonte, horario: r.carimbo.horario.toISOString() },
    criadoEm: r.criadoEm.toISOString(),
  };
}

function detalhe(r: DadosRegistro) {
  return {
    ...resumo(r),
    solicitacaoId: r.solicitacaoId,
    evidenciaId: r.evidenciaId,
    manifestoSha256: r.manifestoSha256,
    arquivos: r.arquivos.map((a) => ({ nome: a.nome, tipo: a.tipo, sha256: a.sha256, tamanhoBytes: a.tamanhoBytes })),
  };
}
