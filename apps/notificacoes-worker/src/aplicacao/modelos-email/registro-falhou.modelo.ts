import { Destinatario, EmailMontado, EventoNotificacao, ModeloEmail } from '../../dominio';
import { escaparHtml, htmlSimples, resumir, saudacao, textoObrigatorio, textoOpcional, textoSimples } from './comum';

const MOTIVO_PADRAO = 'A página não pôde ser capturada depois de 3 tentativas.';

/**
 * Aviso de falha (comp. 08): a captura caiu na DLQ e o crédito foi devolvido.
 * dados = { solicitacaoId, url, titulo?, motivo? }, publicados pelo captura-worker.
 */
export class RegistroFalhouModelo implements ModeloEmail {
  montar(evento: EventoNotificacao, destinatario: Destinatario): EmailMontado {
    const url = textoObrigatorio(evento, 'url');
    const titulo = textoOpcional(evento, 'titulo');
    const motivo = resumir(textoOpcional(evento, 'motivo') ?? MOTIVO_PADRAO);

    return {
      assunto: `Não foi possível concluir o registro${titulo ? `: ${titulo}` : ''}`,
      texto: textoSimples([
        saudacao(destinatario),
        '',
        'Não conseguimos concluir a captura que você pediu.',
        '',
        ...(titulo ? [`Título: ${titulo}`] : []),
        `URL: ${url}`,
        `Motivo: ${motivo}`,
        '',
        'O crédito reservado para esta captura foi devolvido à sua carteira.',
        'Você pode tentar de novo pelo Veridit.',
      ]),
      html: htmlSimples([
        escaparHtml(saudacao(destinatario)),
        'Não conseguimos concluir a captura que você pediu.',
        [
          ...(titulo ? [`<strong>Título:</strong> ${escaparHtml(titulo)}`] : []),
          `<strong>URL:</strong> ${escaparHtml(url)}`,
          `<strong>Motivo:</strong> ${escaparHtml(motivo)}`,
        ].join('<br>\n    '),
        '<strong>O crédito reservado para esta captura foi devolvido à sua carteira.</strong> Você pode tentar de novo pelo Veridit.',
      ]),
    };
  }
}
