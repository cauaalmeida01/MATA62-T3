import { Module } from '@nestjs/common';
import { HealthModule, JwtAuthGuard, PUBLICADOR_NOTIFICACAO, TOKENS_REVOGADOS } from '@app/compartilhado';
import { PostgresTokensRevogados, SqsPublicadorNotificacao } from '@app/infra';
import { AvisarConclusaoRegistro } from './aplicacao/avisar-conclusao';
import { ConcluirRegistro } from './aplicacao/concluir-registro';
import { DetalharRegistro, ListarRegistros } from './aplicacao/consultar-registros';
import { GerarRelatorioRegistro } from './aplicacao/gerar-relatorio';
import { ObterArquivoRegistro } from './aplicacao/obter-arquivo-registro';
import { PacoteZipService } from './aplicacao/pacote-zip.service';
import {
  CREDITOS_CLIENT,
  EVIDENCIA_ARQUIVOS_CLIENT,
  EVIDENCIA_ARQUIVOS_CLIENT_CONFIG,
  GERADOR_RELATORIO,
  REGISTRO_REPOSITORIO,
} from './dominio/portas';
import { ConclusaoController, RegistrosController } from './entrada/registros.controller';
import { CREDITOS_URL, CreditosClientHttp } from './infra/creditos-client.http';
import { EvidenciaArquivosClientHttp } from './infra/evidencia-arquivos-client.http';
import { PdfKitGeradorRelatorio } from './infra/pdfkit-gerador-relatorio';
import { PrismaService } from './infra/prisma.service';
import { RegistroRepositorioPrisma } from './infra/registro-repositorio.prisma';
import { RelatoriosDatabaseService } from './infra/relatorios-database.service';

/**
 * Serviço Registros e Relatórios (comp. 15 Conclusão do Registro, 16 Relatório, 17 Pacote, 18 Consulta).
 *
 * Raiz de composição: o único lugar que sabe qual implementação atende cada porta.
 * Trocar Prisma ou HTTP por outra tecnologia muda só esta lista (DIP + OCP).
 */
@Module({
  imports: [HealthModule.para('relatorios-api')],
  controllers: [RegistrosController, ConclusaoController],
  providers: [
    ConcluirRegistro,
    AvisarConclusaoRegistro,
    ListarRegistros,
    DetalharRegistro,
    PacoteZipService,
    GerarRelatorioRegistro,
    ObterArquivoRegistro,
    JwtAuthGuard,
    PrismaService,
    RelatoriosDatabaseService,
    { provide: REGISTRO_REPOSITORIO, useClass: RegistroRepositorioPrisma },
    { provide: CREDITOS_CLIENT, useClass: CreditosClientHttp },
    { provide: EVIDENCIA_ARQUIVOS_CLIENT_CONFIG, useFactory: () => ({
      baseUrl: obrigatoria('EVIDENCIA_URL'),
      chaveInterna: obrigatoria('EVIDENCIA_INTERNAL_KEY'),
    }) },
    { provide: EVIDENCIA_ARQUIVOS_CLIENT, useClass: EvidenciaArquivosClientHttp },
    // REQ14: trocar a biblioteca de PDF é trocar esta linha.
    { provide: GERADOR_RELATORIO, useClass: PdfKitGeradorRelatorio },
    { provide: CREDITOS_URL, useFactory: () => obrigatoria('CREDITOS_URL') },
    { provide: PUBLICADOR_NOTIFICACAO, useFactory: () => new SqsPublicadorNotificacao() },
    {
      provide: TOKENS_REVOGADOS,
      useFactory: (db: RelatoriosDatabaseService) => new PostgresTokensRevogados(db),
      inject: [RelatoriosDatabaseService],
    },
  ],
})
export class AppModule {}

function obrigatoria(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ${nome} não definida`);
  return valor;
}
