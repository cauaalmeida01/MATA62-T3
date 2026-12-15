/** Guarda os tokens de recuperação de senha (só o hash) e controla validade e uso único. */
export const TOKENS_RECUPERACAO = Symbol('TOKENS_RECUPERACAO');

export interface NovoTokenRecuperacao {
  tokenHash: string;
  usuarioId: string;
  expiraEm: Date;
}

export interface ITokensRecuperacaoRepository {
  salvar(token: NovoTokenRecuperacao): Promise<void>;
  /**
   * Marca o token como usado e devolve o dono, numa operação só. Devolve null se o
   * token não existe, já venceu ou já foi usado. Dois pedidos com o mesmo token ao
   * mesmo tempo: só um recebe o usuarioId.
   */
  consumir(tokenHash: string): Promise<string | null>;
  /** Invalida os outros links ainda abertos do usuário (depois que a senha mudou). */
  invalidarAbertos(usuarioId: string): Promise<void>;
}
