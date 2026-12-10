import { Destinatario, EmailMontado, EventoNotificacao, ModeloEmail } from '../../dominio';
import { dataHoraBrasilia, escaparHtml, htmlSimples, saudacao, textoObrigatorio, textoSimples } from './comum';

/**
 * REQ11b: confirmação da captura. dados = { registroId, url, titulo, concluidoEm,
 * tipoCarimbo, hashManifesto }, publicados pela relatorios-api.
 */
export class RegistroConcluidoModelo implements ModeloEmail {
  constructor(private readonly webUrl: string) {}

  montar(evento: EventoNotificacao, destinatario: Destinatario): EmailMontado {
    const registroId = textoObrigatorio(evento, 'registroId');
    const url = textoObrigatorio(evento, 'url');
    const titulo = textoObrigatorio(evento, 'titulo');
    const concluidoEm = dataHoraBrasilia(textoObrigatorio(evento, 'concluidoEm'));
    const tipoCarimbo = descreverCarimbo(textoObrigatorio(evento, 'tipoCarimbo'));
    const hash = textoObrigatorio(evento, 'hashManifesto');
    const link = `${this.webUrl.replace(/\/+$/, '')}/registros/${encodeURIComponent(registroId)}`;

    return {
      assunto: `Registro concluído: ${titulo}`,
      texto: textoSimples([
        saudacao(destinatario),
        '',
        'A captura que você pediu foi concluída e a evidência foi selada.',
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
        'A captura que você pediu foi concluída e a evidência foi selada.',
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
