import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { IPublicadorNotificacao, PUBLICADOR_NOTIFICACAO } from '@app/compartilhado';
import {
  ITokensRecuperacaoRepository,
  IUsuarioRepository,
  TOKENS_RECUPERACAO,
  TokenRecuperacao,
  USUARIO_REPOSITORY,
  Usuario,
  VALIDADE_TOKEN_RECUPERACAO_MINUTOS,
} from '../dominio';

/** Endereço do front, usado no link do e-mail (WEB_URL no .env). */
export const WEB_URL = Symbol('WEB_URL');

export interface SolicitarRecuperacaoSenhaCommand {
  email: string;
}

/**
 * REQ02, primeira parte: pedir o link de recuperação.
 * Não devolve nada e nunca lança erro por e-mail desconhecido: a rota responde 202
 * sempre, para ninguém usar esta tela para descobrir quem tem conta no Veridit.
 */
@Injectable()
export class SolicitarRecuperacaoSenhaUseCase {
  private readonly logger = new Logger(SolicitarRecuperacaoSenhaUseCase.name);

  constructor(
    @Inject(USUARIO_REPOSITORY) private readonly usuarios: IUsuarioRepository,
    @Inject(TOKENS_RECUPERACAO) private readonly tokens: ITokensRecuperacaoRepository,
    @Inject(PUBLICADOR_NOTIFICACAO) private readonly publicador: IPublicadorNotificacao,
    @Inject(WEB_URL) private readonly webUrl: string,
  ) {}

  async executar(comando: SolicitarRecuperacaoSenhaCommand): Promise<void> {
    const usuario = await this.usuarios.buscarPorEmail(Usuario.normalizarEmail(comando.email ?? ''));
    if (!usuario) return;

    const token = TokenRecuperacao.gerar();
    await this.tokens.salvar({
      tokenHash: token.hash,
      usuarioId: usuario.id,
      expiraEm: new Date(Date.now() + VALIDADE_TOKEN_RECUPERACAO_MINUTOS * 60_000),
    });

    const link = `${this.webUrl.replace(/\/+$/, '')}/nova-senha?token=${encodeURIComponent(token.valor)}`;
    // Se a fila falhar, a resposta continua 202 (senão o erro revelaria que a conta existe).
    // O usuário pode pedir de novo; o token que ficou no banco vence sozinho em 30 minutos.
    await this.publicador
      .publicar({ eventoId: randomUUID(), tipo: 'RECUPERACAO_SENHA', email: usuario.email, dados: { link } })
      .catch((erro) => this.logger.warn(`E-mail de recuperação não foi publicado para ${usuario.id}: ${erro}`));
  }
}
