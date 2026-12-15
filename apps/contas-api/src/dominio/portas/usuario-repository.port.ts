import { Usuario } from '../usuario.entity';

export const USUARIO_REPOSITORY = Symbol('USUARIO_REPOSITORY');

export interface IUsuarioRepository {
  existeEmail(email: string): Promise<boolean>;
  existeCpfHash(cpfHash: string): Promise<boolean>;
  /** Lança Conflito se o e-mail ou o CPF já existirem (inclusive em corrida). */
  criar(usuario: Usuario): Promise<void>;
  buscarPorEmail(email: string): Promise<Usuario | null>;
  /** Id que não é UUID devolve null (não existe), em vez de erro do banco. */
  buscarPorId(id: string): Promise<Usuario | null>;
  /** REQ02: troca o hash da senha. */
  atualizarSenha(id: string, senhaHash: string): Promise<void>;
}
