import { Injectable } from '@nestjs/common';
import { BancoPostgres, DDL_TOKENS_REVOGADOS } from '../postgres/banco-postgres';

export const DDL_SCHEMA_CONTAS = `
CREATE SCHEMA IF NOT EXISTS contas;

CREATE TABLE IF NOT EXISTS contas.usuarios (
  id UUID PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  senha_hash TEXT NOT NULL,
  tipo VARCHAR(16) NOT NULL CHECK (tipo IN ('ADVOGADO', 'COMUM')),
  cpf_cifrado TEXT NOT NULL,
  cpf_hash CHAR(64) NOT NULL UNIQUE,
  oab VARCHAR(32) NULL,
  telefone VARCHAR(32) NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (tipo <> 'ADVOGADO' OR oab IS NOT NULL)
);

-- REQ02: links de recuperação de senha. Só o SHA-256 do token; o valor vai apenas no e-mail.
CREATE TABLE IF NOT EXISTS contas.tokens_recuperacao_senha (
  token_hash CHAR(64) PRIMARY KEY,
  usuario_id UUID NOT NULL REFERENCES contas.usuarios(id) ON DELETE CASCADE,
  expira_em TIMESTAMPTZ NOT NULL,
  usado_em TIMESTAMPTZ NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS tokens_recuperacao_senha_usuario_idx
  ON contas.tokens_recuperacao_senha (usuario_id) WHERE usado_em IS NULL;
${DDL_TOKENS_REVOGADOS}`;

@Injectable()
export class ContasDatabaseService extends BancoPostgres {
  constructor() {
    super(DDL_SCHEMA_CONTAS);
  }
}
