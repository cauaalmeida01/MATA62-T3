import { Injectable } from '@nestjs/common';
import { ContasDatabaseService } from '@app/infra';
import { ITokensRecuperacaoRepository, NovoTokenRecuperacao } from '../dominio';

/** Adaptador da porta ITokensRecuperacaoRepository sobre contas.tokens_recuperacao_senha. */
@Injectable()
export class PostgresTokensRecuperacaoRepository implements ITokensRecuperacaoRepository {
  constructor(private readonly db: ContasDatabaseService) {}

  async salvar(t: NovoTokenRecuperacao): Promise<void> {
    await this.db.query(
      `INSERT INTO contas.tokens_recuperacao_senha (token_hash, usuario_id, expira_em) VALUES ($1, $2, $3)`,
      [t.tokenHash, t.usuarioId, t.expiraEm],
    );
  }

  async consumir(tokenHash: string): Promise<string | null> {
    // Um UPDATE só: confere validade e uso e já marca como usado. Se dois pedidos
    // chegam juntos com o mesmo token, o banco deixa só um deles mudar a linha.
    const r = await this.db.query<{ usuario_id: string }>(
      `UPDATE contas.tokens_recuperacao_senha
          SET usado_em = NOW()
        WHERE token_hash = $1 AND usado_em IS NULL AND expira_em > NOW()
      RETURNING usuario_id`,
      [tokenHash],
    );
    return r.rows[0]?.usuario_id ?? null;
  }

  async invalidarAbertos(usuarioId: string): Promise<void> {
    await this.db.query(
      `UPDATE contas.tokens_recuperacao_senha SET usado_em = NOW() WHERE usuario_id = $1 AND usado_em IS NULL`,
      [usuarioId],
    );
  }
}
