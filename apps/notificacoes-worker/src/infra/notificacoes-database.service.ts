import { Injectable } from '@nestjs/common';
import { BancoPostgres } from '@app/infra';

/** Esquema "notificacoes" (docs/contratos.md, seção 6): só o notificacoes-worker lê e escreve aqui. */
export const DDL_NOTIFICACOES = `
CREATE SCHEMA IF NOT EXISTS notificacoes;
CREATE TABLE IF NOT EXISTS notificacoes.enviadas (
  evento_id UUID PRIMARY KEY,
  tipo VARCHAR(32) NOT NULL,
  enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

@Injectable()
export class NotificacoesDatabaseService extends BancoPostgres {
  constructor() {
    super(DDL_NOTIFICACOES);
  }
}
