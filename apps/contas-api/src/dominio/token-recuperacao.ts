import { createHash, randomBytes } from 'node:crypto';

/** REQ02: o link de recuperação vale por 30 minutos (o e-mail do notificacoes-worker anuncia o mesmo prazo). */
export const VALIDADE_TOKEN_RECUPERACAO_MINUTOS = 30;

/**
 * Token do link "criar uma senha nova". O valor vai só no e-mail; o banco guarda
 * apenas o SHA-256 dele. Assim, quem ler a tabela não consegue usar nenhum link.
 * Não precisa de sal: o token já é aleatório (32 bytes), não dá para adivinhar.
 */
export class TokenRecuperacao {
  private constructor(
    readonly valor: string,
    readonly hash: string,
  ) {}

  static gerar(): TokenRecuperacao {
    const valor = randomBytes(32).toString('base64url');
    return new TokenRecuperacao(valor, TokenRecuperacao.hashDe(valor));
  }

  static hashDe(valor: string): string {
    return createHash('sha256').update(valor ?? '').digest('hex');
  }
}
