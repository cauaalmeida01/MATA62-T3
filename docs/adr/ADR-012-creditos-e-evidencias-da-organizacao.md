# ADR-012 — Créditos e evidências da organização

- **Status:** Proposta
- **Data:** 01/12/2026
- **ADRs afetadas:** emenda a ADR-004 do T2 (débito de créditos) e a ADR-010 (contratos entre serviços)

## Contexto

A demanda do cliente pede que créditos e evidências sejam compartilhados entre os usuários da mesma organização. Um escritório compra créditos uma vez, e qualquer registrador gasta deles; qualquer membro consulta os registros do escritório.

Hoje tudo pertence ao usuário:

- a carteira é `creditos.carteiras`, com `user_id` como chave primária, e a reserva trava essa linha com `SELECT ... FOR UPDATE` (`postgres-repositorio-creditos.ts`);
- `registro.solicitacoes`, `evidencia.evidencias` e `relatorios.registros` guardam `user_id`;
- `GET /api/registros` filtra por `user_id`, e `GET /api/registros/:id` responde 404 para registro de outro usuário (`consultar-registros.ts`);
- a mensagem da fila e as rotas internas levam só `userId`.

A ADR-011 define a organização e diz que o usuário individual é uma organização de um membro só.

## Decisão

- **A carteira passa a ser da organização.** `creditos.carteiras` troca `user_id` por `org_id` como chave. A reserva grava `org_id` e também `user_id`, o membro que pediu, para auditoria.
- **Registros e evidências ganham `org_id`.** `registro.solicitacoes`, `evidencia.evidencias` e `relatorios.registros` passam a ter `org_id`, além do `user_id` que já têm.
- **As consultas filtram pela organização do token.** A lista e o detalhe de registros filtram por `org_id`. Registro de outra organização responde 404, como hoje responde para outro usuário.
- **Contratos que mudam** (`docs/contratos.md`, atualizado no mesmo pull request da implementação, como manda a ADR-010):

  | Contrato | Hoje | Proposto |
  |---|---|---|
  | `POST /api/internal/carteiras` | `{ userId }` | `{ orgId }` |
  | `POST /api/internal/reservas` | `{ userId, solicitacaoId, quantidade }` | `{ orgId, userId, solicitacaoId, quantidade }` |
  | Mensagem da fila `captura` | `versao: 1`, com `userId` | `versao: 2`, com `orgId` e `userId` |
  | Metadados da evidência e conclusão do registro | `userId` | `orgId` e `userId` |
  | `compartilhado.trilha_auditoria` | `user_id` | `org_id` e `user_id` (o membro que agiu) |

- **Migração sem mudança de comportamento.** Cada usuário atual vira uma organização individual com o **mesmo id** do usuário (proposto). Assim a carteira, as reservas e os registros recebem `org_id = user_id`, sem mover saldo, e quem usa o sistema sozinho não percebe diferença.
- O worker aceita mensagens `versao: 1` durante a transição, usando `orgId = userId`, para não perder capturas que já estavam na fila.

## Alternativas consideradas

1. **Carteira por usuário, com transferência entre membros.** Descartada: o administrador teria de redistribuir créditos à mão, e a demanda fala em compartilhar, não em transferir.
2. **Carteira da organização e carteira do usuário ao mesmo tempo.** Descartada: dois saldos para escolher em cada reserva, e a regra de qual gastar primeiro vira mais uma decisão do cliente.
3. **Filtrar por organização só no front.** Descartada: a ADR-001 do T2 exige a checagem em cada serviço, no servidor.

## Justificativa

Com o usuário individual tratado como organização de um membro (ADR-011), trocar o dono de `user_id` para `org_id` é uma mudança só, que vale para todos os clientes. Guardar o `user_id` ao lado preserva a auditabilidade: a organização é dona, mas a trilha mostra quem pediu cada registro. O mecanismo de reservar, efetivar e liberar da ADR-004 não muda.

## Consequências

**Positivas**
- Créditos e registros compartilhados sem regra especial para cada tipo de cliente.
- A trilha continua respondendo "quem fez", agora com "para qual organização".
- A migração é transparente para os usuários atuais.

**Negativas**
- Mais concorrência na mesma linha da carteira: vários membros reservando ao mesmo tempo esperam o mesmo `FOR UPDATE`. A trava continua garantindo que o crédito não é gasto duas vezes; o custo é espera, não erro. A transação da reserva é curta, então só deve pesar em organizações muito grandes.
- Quatro contratos e quatro esquemas mudam juntos. A mensagem da fila precisa de versão nova e de um período em que o worker aceita as duas.
- Um membro `CONSULTA` passa a ver todos os registros da organização. Se o cliente pedir registros privados dentro da organização, será outra decisão.

## Requisitos e restrições relacionados

- Demanda do cliente de 01/12/2026, item 2.
- Top 4: Confiabilidade (débito de créditos, ADR-004) e Auditabilidade (trilha).
- REQ08 (reserva), REQ11 (conclusão e efetivação), REQ12 e REQ13 (consultas).

## Escopo no T3

**Implementar agora**
- Coluna `org_id` em `creditos.carteiras`, `creditos.reservas`, `registro.solicitacoes`, `evidencia.evidencias` e `relatorios.registros`, preenchida com o `user_id` (organização individual). Nos serviços com DDL no boot, com `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, porque o `CREATE TABLE IF NOT EXISTS` não altera tabela que já existe; na relatorios-api, com uma migração nova do Prisma.
- Filtro por `org_id` na lista e no detalhe de registros da relatorios-api, lendo o `org` do token (ADR-011).

**Não dá tempo**
- Trocar a chave da carteira de `user_id` para `org_id` e mudar o contrato da reserva: mexe em creditos-api, registro-api e captura-worker ao mesmo tempo, com testes de concorrência.
- Mensagem da fila `versao: 2` e o período de convivência com a `versao: 1`: exige testar o worker com as duas versões.
- `org_id` na trilha de auditoria: a trilha é encadeada por hash, e mudar o que entra no hash exige decidir como verificar as entradas antigas.
- Migração dos dados existentes (criar as organizações individuais dos usuários atuais): o ambiente de demonstração pode ser recriado do zero, e a migração só faz sentido junto com as migrações versionadas da ADR-013.
