import { Injectable } from '@nestjs/common';
import { createTransport, Transporter } from 'nodemailer';
import { EmailParaEnviar, FalhaIntegracaoNotificacao, IEnviadorEmail } from '../dominio';

/**
 * Adaptador SMTP (nodemailer). No T3 aponta para o Mailpit (mailpit:1025), no lugar do
 * Amazon SES (ADR-006). Os e-mails aparecem em http://localhost:8025.
 */
@Injectable()
export class SmtpEnviadorEmail implements IEnviadorEmail {
  private readonly transporte: Pick<Transporter, 'sendMail'>;
  private readonly remetente: string;

  constructor(transporte?: Pick<Transporter, 'sendMail'>) {
    this.remetente = process.env.SMTP_REMETENTE ?? 'Veridit <nao-responda@veridit.local>';
    this.transporte =
      transporte ??
      createTransport({
        host: process.env.SMTP_HOST ?? 'mailpit',
        port: Number(process.env.SMTP_PORT ?? 1025),
        // Mailpit não usa TLS nem autenticação. Com um SMTP real, defina SMTP_USUARIO e SMTP_SENHA.
        secure: process.env.SMTP_SEGURO === 'true',
        auth: process.env.SMTP_USUARIO
          ? { user: process.env.SMTP_USUARIO, pass: process.env.SMTP_SENHA ?? '' }
          : undefined,
      });
  }

  async enviar(email: EmailParaEnviar): Promise<void> {
    try {
      await this.transporte.sendMail({
        from: this.remetente,
        to: email.para.nome ? { name: email.para.nome, address: email.para.email } : email.para.email,
        subject: email.assunto,
        text: email.texto,
        html: email.html,
      });
    } catch (erro) {
      throw new FalhaIntegracaoNotificacao(
        `Falha ao enviar e-mail por SMTP: ${erro instanceof Error ? erro.message : String(erro)}`,
      );
    }
  }
}
