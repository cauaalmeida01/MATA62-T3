import { DadosRegistro, FonteCarimbo } from './registro';

/**
 * REQ14 — o que vai para o relatório em PDF.
 *
 * É um tipo próprio, e não o DadosRegistro inteiro, por dois motivos:
 * - Privacidade (o Grupo 4 liga o REQ14 à Privacidade): o gerador de PDF nem recebe
 *   userId, reservaId ou chaves de armazenamento. CPF e telefone moram na contas-api
 *   e nunca chegam aqui, então não há como irem parar no PDF por engano.
 * - ISP: o gerador depende só do que imprime.
 */

export type ModoCaptura = 'TELA' | 'VIDEO';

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

/**
 * O modo não é guardado na relatorios-api (não faz parte do contrato da conclusão).
 * Ele é deduzido dos arquivos do pacote selado: se tem vídeo, a captura foi em vídeo.
 * Ver docs/desvios-pendentes.md.
 */
export function deduzirModo(arquivos: { tipo: string }[]): ModoCaptura {
  return arquivos.some((a) => a.tipo === 'VIDEO') ? 'VIDEO' : 'TELA';
}

export function montarDadosRelatorio(registro: DadosRegistro, miniatura: Buffer | undefined, agora: Date): DadosRelatorio {
  return {
    registroId: registro.id,
    url: registro.url,
    titulo: registro.titulo,
    modo: deduzirModo(registro.arquivos),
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
