import { Inject, Injectable } from '@nestjs/common';
import { RegraDeNegocioViolada } from '@app/compartilhado';
import {
  HASHER_SENHA,
  IHasherSenha,
  ITokensRecuperacaoRepository,
  IUsuarioRepository,
  TOKENS_RECUPERACAO,
  TokenRecuperacao,
  USUARIO_REPOSITORY,
} from '../dominio';
import { TAMANHO_MINIMO_SENHA } from './cadastrar-usuario.use-case';

export interface RedefinirSenhaCommand {
  token: string;
  novaSenha: string;
}

/** REQ02, segunda parte: trocar a senha com o token que chegou por e-mail. */
@Injectable()
export class RedefinirSenhaUseCase {
  constructor(
    @Inject(USUARIO_REPOSITORY) private readonly usuarios: IUsuarioRepository,
    @Inject(TOKENS_RECUPERACAO) private readonly tokens: ITokensRecuperacaoRepository,
    @Inject(HASHER_SENHA) private readonly hasher: IHasherSenha,
  ) {}

  async executar(comando: RedefinirSenhaCommand): Promise<void> {
    // Confere a senha antes de gastar o token: senha curta não queima o link.
    if ((comando.novaSenha ?? '').length < TAMANHO_MINIMO_SENHA) {
      throw new RegraDeNegocioViolada(`A senha precisa ter pelo menos ${TAMANHO_MINIMO_SENHA} caracteres`);
    }

    // Inexistente, vencido ou já usado: a mesma mensagem para os três.
    const usuarioId = await this.tokens.consumir(TokenRecuperacao.hashDe(comando.token));
    if (!usuarioId) {
      throw new RegraDeNegocioViolada('Link inválido, expirado ou já usado. Peça a recuperação de novo.');
    }

    await this.usuarios.atualizarSenha(usuarioId, await this.hasher.gerarHash(comando.novaSenha));
    await this.tokens.invalidarAbertos(usuarioId);
  }
}
