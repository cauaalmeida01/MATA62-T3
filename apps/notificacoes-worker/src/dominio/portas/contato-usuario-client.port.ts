export const CONTATO_USUARIO_CLIENT = Symbol('CONTATO_USUARIO_CLIENT');

export interface ContatoUsuario {
  nome: string;
  email: string;
}

/** O que o worker precisa da contas-api: nome e e-mail do dono do evento (ADR-010: nada de ler o esquema contas). */
export interface IContatoUsuarioClient {
  /** null se o usuário não existe (404). Lança FalhaIntegracaoNotificacao se a contas-api falhar. */
  buscarContato(usuarioId: string): Promise<ContatoUsuario | null>;
}
