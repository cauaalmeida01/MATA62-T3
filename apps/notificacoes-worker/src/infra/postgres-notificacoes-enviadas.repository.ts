import { Injectable } from '@nestjs/common';
import { INotificacoesEnviadas, TipoNotificacao } from '../dominio';
import { NotificacoesDatabaseService } from './notificacoes-database.service';

@Injectable()
export class PostgresNotificacoesEnviadas implements INotificacoesEnviadas {
  constructor(private readonly db: NotificacoesDatabaseService) {}

  async jaEnviada(eventoId: string): Promise<boolean> {
    const r = await this.db.query('SELECT 1 FROM notificacoes.enviadas WHERE evento_id = $1', [eventoId]);
    return (r.rowCount ?? 0) > 0;
  }

  async registrar(eventoId: string, tipo: TipoNotificacao): Promise<void> {
    // ON CONFLICT: dois workers que enviaram o mesmo evento ao mesmo tempo não quebram aqui.
    await this.db.query(
      `INSERT INTO notificacoes.enviadas (evento_id, tipo) VALUES ($1, $2) ON CONFLICT (evento_id) DO NOTHING`,
      [eventoId, tipo],
    );
  }
}
