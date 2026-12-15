import { Inject, Injectable, Logger } from '@nestjs/common';
import { Readable } from 'node:stream';
import {
  EVIDENCIA_ARQUIVOS_CLIENT,
  GERADOR_RELATORIO,
  IEvidenciaArquivosClient,
  IGeradorRelatorio,
  REGISTRO_REPOSITORIO,
  RegistroRepositorio,
} from '../dominio/portas';
import { DadosRegistro } from '../dominio/registro';
import { montarDadosRelatorio } from '../dominio/relatorio';
import { buscarRegistroDoUsuario } from './consultar-registros';

export interface RelatorioGerado {
  conteudo: Buffer;
  tipoConteudo: string;
  nomeArquivo: string;
}

/**
 * REQ14 — Relatório em PDF do registro (comp. 16).
 *
 * Depende só de portas (DIP): não sabe que o PDF é feito com PDFKit nem que a
 * miniatura vem por HTTP da evidencia-api (a mesma porta que o pacote ZIP usa).
 * A checagem de dono é a mesma do REQ13.
 */
@Injectable()
export class GerarRelatorioRegistro {
  /** Uma miniatura maior que isso não vale a espera nem a memória. */
  static readonly LIMITE_MINIATURA_BYTES = 8 * 1024 * 1024;

  private readonly log = new Logger(GerarRelatorioRegistro.name);

  constructor(
    @Inject(REGISTRO_REPOSITORIO) private readonly registros: RegistroRepositorio,
    @Inject(GERADOR_RELATORIO) private readonly gerador: IGeradorRelatorio,
    @Inject(EVIDENCIA_ARQUIVOS_CLIENT) private readonly arquivos: IEvidenciaArquivosClient,
  ) {}

  async executar(id: string, userId: string): Promise<RelatorioGerado> {
    const registro = (await buscarRegistroDoUsuario(this.registros, id, userId)).paraDados();
    const miniatura = await this.lerMiniatura(registro);
    const conteudo = await this.gerador.gerar(montarDadosRelatorio(registro, miniatura, new Date()));
    return {
      conteudo,
      tipoConteudo: this.gerador.tipoConteudo,
      nomeArquivo: `relatorio-${registro.id}.${this.gerador.extensao}`,
    };
  }

  /** A miniatura é enfeite: se não der para ler o screenshot, o relatório sai sem ela. */
  private async lerMiniatura(registro: DadosRegistro): Promise<Buffer | undefined> {
    const tela = registro.arquivos.find((a) => a.tipo === 'TELA');
    if (!tela || tela.tamanhoBytes > GerarRelatorioRegistro.LIMITE_MINIATURA_BYTES) return undefined;
    try {
      return await juntar(await this.arquivos.obterArquivo(registro.solicitacaoId, tela.nome), GerarRelatorioRegistro.LIMITE_MINIATURA_BYTES);
    } catch (erro) {
      this.log.warn(`Relatório ${registro.id} sem miniatura: ${(erro as Error).message}`);
      return undefined;
    }
  }
}

/** Lê o stream inteiro para a memória, parando se passar do limite. */
async function juntar(fluxo: Readable, limite: number): Promise<Buffer> {
  const partes: Buffer[] = [];
  let total = 0;
  for await (const parte of fluxo) {
    const buffer = Buffer.isBuffer(parte) ? parte : Buffer.from(parte);
    total += buffer.length;
    if (total > limite) {
      fluxo.destroy();
      throw new Error('arquivo grande demais para miniatura');
    }
    partes.push(buffer);
  }
  return Buffer.concat(partes);
}
