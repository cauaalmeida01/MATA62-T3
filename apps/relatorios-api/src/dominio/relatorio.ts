import { DadosRegistro, FonteCarimbo, ModoCaptura } from './registro';

/**
 * REQ14 — o que vai para o relatório em PDF.
 *
 * É um tipo próprio, e não o DadosRegistro inteiro, por dois motivos:
 * - Privacidade (o Grupo 4 liga o REQ14 à Privacidade): o gerador de PDF nem recebe
 *   userId, reservaId ou chaves de armazenamento. CPF e telefone moram na contas-api
 *   e nunca chegam aqui, então não há como irem parar no PDF por engano.
 * - ISP: o gerador depende só do que imprime.
 */

export interface ArquivoRelatorio {
  nome: string;
  tipo: string;
  sha256: string;
  tamanhoBytes: number;
}

export interface DadosRelatorio {
  registroId: string;
  url: string;
  titulo: string;
  modo: ModoCaptura;
  inicio: Date;
  fim: Date;
  duracaoSegundos: number;
  carimbo: { fonte: FonteCarimbo; horario: Date };
  /** true quando a hora veio do relógio do servidor (a FreeTSA não respondeu). */
  carimboSemTerceiro: boolean;
  manifestoSha256: string;
  arquivos: ArquivoRelatorio[];
  /** PNG/JPEG do primeiro screenshot; ausente quando não deu para ler o arquivo. */
  miniatura?: Buffer;
  geradoEm: Date;
}

export function montarDadosRelatorio(registro: DadosRegistro, miniatura: Buffer | undefined, agora: Date): DadosRelatorio {
  return {
    registroId: registro.id,
    url: registro.url,
    titulo: registro.titulo,
    modo: registro.modo,
    inicio: registro.inicio,
    fim: registro.fim,
    duracaoSegundos: Math.max(0, Math.round((registro.fim.getTime() - registro.inicio.getTime()) / 1000)),
    carimbo: { ...registro.carimbo },
    carimboSemTerceiro: registro.carimbo.fonte === 'RELOGIO_LOCAL',
    manifestoSha256: registro.manifestoSha256,
    // Copia campo a campo: a "chave" do armazenamento fica de fora.
    arquivos: registro.arquivos.map(({ nome, tipo, sha256, tamanhoBytes }) => ({ nome, tipo, sha256, tamanhoBytes })),
    miniatura,
    geradoEm: agora,
  };
}
