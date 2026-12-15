-- Modo da captura (TELA ou VIDEO), agora enviado na conclusão (docs/contratos.md, seção 3).
-- Os registros anteriores ficam como TELA pelo default: a tabela é somente inclusão
-- (trigger registros_somente_inclusao), então não há UPDATE retroativo.
ALTER TABLE "relatorios"."registros" ADD COLUMN "modo" TEXT NOT NULL DEFAULT 'TELA';
