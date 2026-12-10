import { Injectable } from '@nestjs/common';
import { ContatoUsuario, FalhaIntegracaoNotificacao, IContatoUsuarioClient } from '../dominio';

/** GET /api/internal/usuarios/:id/contato da contas-api (docs/contratos.md, seção 3). */
@Injectable()
export class HttpContatoUsuarioClient implements IContatoUsuarioClient {
  private readonly baseUrl: string;

  constructor(baseUrl = process.env.CONTAS_URL ?? 'http://contas-api:3000/api') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  async buscarContato(usuarioId: string): Promise<ContatoUsuario | null> {
    let resposta: Response;
    try {
      resposta = await fetch(`${this.baseUrl}/internal/usuarios/${encodeURIComponent(usuarioId)}/contato`, {
        signal: AbortSignal.timeout(5_000),
      });
    } catch (erro) {
      throw new FalhaIntegracaoNotificacao(
        `contas-api indisponível ao buscar o contato do usuário ${usuarioId}: ${erro instanceof Error ? erro.message : String(erro)}`,
      );
    }

    if (resposta.status === 404) return null;
    if (!resposta.ok) {
      throw new FalhaIntegracaoNotificacao(
        `contas-api respondeu ${resposta.status} ao buscar o contato do usuário ${usuarioId}`,
      );
    }
    const corpo = (await resposta.json()) as Partial<ContatoUsuario>;
    if (typeof corpo.email !== 'string' || !corpo.email) {
      throw new FalhaIntegracaoNotificacao('contas-api devolveu um contato sem e-mail');
    }
    return { nome: corpo.nome ?? '', email: corpo.email };
  }
}
