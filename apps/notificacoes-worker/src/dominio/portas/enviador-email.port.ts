import { EmailParaEnviar } from '../modelos';

export const ENVIADOR_EMAIL = Symbol('ENVIADOR_EMAIL');

/** Manda um e-mail já montado. Não sabe de eventos nem de modelos (SMTP no T3, SES em produção). */
export interface IEnviadorEmail {
  enviar(email: EmailParaEnviar): Promise<void>;
}
