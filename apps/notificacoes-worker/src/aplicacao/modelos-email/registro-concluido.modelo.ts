import { Destinatario, EmailMontado, EventoNotificacao, ModeloEmail } from '../../dominio';
import { dataHoraBrasilia, escaparHtml, htmlSimples, saudacao, textoObrigatorio, textoOpcional, textoSimples } from './comum';

/** Evento sem modo (publicado antes deste campo existir) usa a frase de tela. */
const FRASES: Record<string, string> = {
  TELA: 'Sua captura de tela foi concluída',
  VIDEO: 'Sua gravação em vídeo foi concluída',
};

/**
 * REQ11b (tela) e REQ10 (vídeo): confirmação da captura. dados = { registroId, url, titulo,
 * modo, concluidoEm, tipoCarimbo, hashManifesto }, publicados pela relatorios-api.
 * O modo é dado do evento, e não outro tipo: só muda a frase.
 */
export class RegistroConcluidoModelo implements ModeloEmail {
  constructor(private readonly webUrl: string) {}

  montar(evento: EventoNotificacao, destinatario: Destinatario): EmailMontado {
    const registroId = textoObrigatorio(evento, 'registroId');
    const url = textoObrigatorio(evento, 'url');
    const titulo = textoObrigatorio(evento, 'titulo');
    const frase = FRASES[textoOpcional(evento, 'modo') ?? 'TELA'] ?? FRASES.TELA;
    const concluidoEm = dataHoraBrasilia(textoObrigatorio(evento, 'concluidoEm'));
    const tipoCarimbo = descreverCarimbo(textoObrigatorio(evento, 'tipoCarimbo'));
    const hash = textoObrigatorio(evento, 'hashManifesto');
    const link = `${this.webUrl.replace(/\/+$/, '')}/registros/${encodeURIComponent(registroId)}`;

    return {
      assunto: `${frase}: ${titulo}`,
      texto: textoSimples([
        saudacao(destinatario),
        '',
        `${frase} e a evidência foi selada.`,
        '',
        `Título: ${titulo}`,
        `URL: ${url}`,
        `Concluído em: ${concluidoEm}`,
        `Carimbo do tempo: ${tipoCarimbo}`,
        `Hash do manifesto (SHA-256): ${hash}`,
        '',
        `Veja os detalhes do registro: ${link}`,
      ]),
      html: htmlSimples([
        escaparHtml(saudacao(destinatario)),
        `${frase} e a evidência foi selada.`,
        [
          `<strong>Título:</strong> ${escaparHtml(titulo)}`,
          `<strong>URL:</strong> ${escaparHtml(url)}`,
          `<strong>Concluído em:</strong> ${escaparHtml(concluidoEm)}`,
          `<strong>Carimbo do tempo:</strong> ${escaparHtml(tipoCarimbo)}`,
          `<strong>Hash do manifesto (SHA-256):</strong> <code>${escaparHtml(hash)}</code>`,
        ].join('<br>\n    '),
        `<a href="${escaparHtml(link)}">Ver os detalhes do registro</a>`,
      ]),
    };
  }
}

/** O usuário precisa saber quando o carimbo não tem valor de prova de data (ADR-008). */
function descreverCarimbo(fonte: string): string {
  if (fonte === 'FREETSA') return 'FreeTSA (RFC 3161)';
  if (fonte === 'RELOGIO_LOCAL') return 'relógio do servidor (a autoridade de carimbo não respondeu; sem valor de prova de data)';
  return fonte;
}
