import { Inject, Injectable } from '@nestjs/common';
import { RecursoNaoEncontrado } from '@app/compartilhado';
import { IUsuarioRepository, USUARIO_REPOSITORY } from '../dominio';

export interface ContatoOutput {
  nome: string;
  email: string;
}

/**
 * Nome e e-mail de um usuário, para o notificacoes-worker saber para quem mandar o e-mail.
 * Rota interna: o worker não lê o esquema contas (ADR-010), pergunta à contas-api.
 * Devolve só o necessário para o e-mail: nada de CPF, OAB ou telefone.
 */
@Injectable()
export class ConsultarContatoUseCase {
  constructor(@Inject(USUARIO_REPOSITORY) private readonly usuarios: IUsuarioRepository) {}

  async executar(usuarioId: string): Promise<ContatoOutput> {
    const usuario = await this.usuarios.buscarPorId(usuarioId);
    if (!usuario) throw new RecursoNaoEncontrado('Usuário não encontrado');
    return { nome: usuario.nome, email: usuario.email };
  }
}
