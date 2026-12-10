import { Destinatario, EmailMontado, EventoNotificacao, ModeloEmail } from '../../dominio';
import { escaparHtml, htmlSimples, saudacao, textoObrigatorio, textoSimples } from './comum';

/** Validade anunciada no e-mail. O token gerado pela contas-api (REQ02) precisa expirar no mesmo prazo. */
export const VALIDADE_LINK_SENHA_MINUTOS = 30;

/** REQ02: link para criar uma senha nova. dados = { link }, publicado pela contas-api com email direto. */
export class RecuperacaoSenhaModelo implements ModeloEmail {
  montar(evento: EventoNotificacao, destinatario: Destinatario): EmailMontado {
    const link = textoObrigatorio(evento, 'link');

    return {
      assunto: 'Recuperação de senha do Veridit',
      texto: textoSimples([
        saudacao(destinatario),
        '',
        'Recebemos um pedido para criar uma senha nova para a sua conta no Veridit.',
        `Use o link abaixo. Ele vale por ${VALIDADE_LINK_SENHA_MINUTOS} minutos e só pode ser usado uma vez:`,
        '',
        link,
        '',
        'Se você não pediu, ignore este e-mail: a sua senha continua a mesma.',
      ]),
      html: htmlSimples([
        escaparHtml(saudacao(destinatario)),
        'Recebemos um pedido para criar uma senha nova para a sua conta no Veridit.',
        `<a href="${escaparHtml(link)}">Criar uma senha nova</a><br>\n    O link vale por ${VALIDADE_LINK_SENHA_MINUTOS} minutos e só pode ser usado uma vez.`,
        'Se você não pediu, ignore este e-mail: a sua senha continua a mesma.',
      ]),
    };
  }
}
