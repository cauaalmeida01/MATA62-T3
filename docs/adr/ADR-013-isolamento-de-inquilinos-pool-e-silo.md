# ADR-013 — Isolamento de inquilinos híbrido: pool e silo

- **Status:** Proposta
- **Data:** 01/12/2026
- **ADRs afetadas:** emenda a ADR-005 do T2 (banco compartilhado com esquema por serviço) e a ADR-010 (cada serviço é dono do seu esquema)

## Contexto

A demanda do cliente pede que os dados de cada organização fiquem isolados dos das outras. As instituições públicas vão além: não aceitam que seus dados fiquem no mesmo banco de outras organizações. Para individuais e pequenos escritórios, o custo por cliente deve ficar perto do atual.

Hoje há um único banco PostgreSQL (`veridit`) e um bucket (`evidencias`):

- cada serviço abre um pool de conexões a partir de `DATABASE_URL` (classe `BancoPostgres` em `libs/infra`; a registro-api tem uma classe própria, `RegistroDatabaseService`, com o mesmo funcionamento). Todos usam a mesma URL e o mesmo usuário do banco;
- cada serviço tem seu esquema e o cria ao subir com `CREATE ... IF NOT EXISTS`. A exceção é a relatorios-api, que usa Prisma com migrações versionadas (`apps/relatorios-api/prisma/migrations`) e a URL `DATABASE_URL_RELATORIOS`;
- o isolamento entre usuários existe só no código: cada consulta filtra por `user_id`. Uma consulta esquecida sem esse filtro vaza dados, e o banco não impede.

## Decisão

Dois modelos de implantação de inquilino, escolhidos por organização:

| | **Pool** | **Silo** |
|---|---|---|
| Para quem | Individuais e pequenos escritórios | Instituições públicas (e quem pagar por isso) |
| Banco | O banco compartilhado de hoje | Um banco PostgreSQL só da organização |
| Bucket | `evidencias`, com prefixo por organização | Um bucket só da organização, com Object Lock |
| Isolamento | Coluna `org_id` em todas as tabelas (ADR-012) e **Row-Level Security** do PostgreSQL | Físico: outro banco e outro bucket |
| Custo | Igual ao atual | Um banco e um bucket a mais por organização |

- **RLS no pool.** Cada tabela com `org_id` ganha uma política `USING (org_id = current_setting('app.org_id')::uuid)`. O serviço abre uma transação por requisição e roda `SET LOCAL app.org_id = '<org do token>'` antes das consultas. Isso leva para o banco o isolamento que hoje depende só do código.
- **Catálogo de inquilinos** (proposto): uma tabela que mapeia cada organização para o modelo (`POOL` ou `SILO`), a conexão do banco e o bucket. Fica no banco compartilhado, junto com as contas, porque o login acontece antes de se saber a organização.
- **Resolução da conexão por organização.** Cada serviço pede a conexão a uma porta nova (proposta: `IResolvedorDeConexao`), que recebe o `org` e devolve o pool certo. Nas APIs, o `org` vem do token (ADR-011); no captura-worker, da mensagem da fila (ADR-012). Os repositórios não mudam: continuam recebendo um `ExecutorSql`.
- **Migrações versionadas em todos os serviços.** O DDL no boot cria esquemas num único banco; com N bancos de silo, cada mudança de tabela precisa ser aplicada e registrada em cada um. Todos os serviços passam a ter migrações versionadas, como a relatorios-api já tem.
- **relatorios-api:** um `PrismaClient` por inquilino silo, criado sob demanda e guardado em cache, porque o Prisma recebe a URL na criação do cliente.

## Alternativas consideradas

1. **Banco por inquilino para todos.** Descartada: atende o isolamento, mas multiplica o custo para milhares de usuários individuais, contra o que a demanda pede.
2. **Só `org_id`, sem RLS.** Descartada: é o modelo de hoje, com o mesmo risco de uma consulta sem filtro. E não atende as instituições públicas, que não aceitam banco compartilhado.
3. **Esquema por inquilino no mesmo banco.** Descartada: os dados continuam no mesmo banco, o que as instituições públicas recusam, e milhares de esquemas complicam migrações e backup tanto quanto bancos separados.

## Justificativa

A demanda tem duas exigências que puxam para lados opostos: isolamento forte para alguns e custo baixo para a maioria. O modelo híbrido dá a cada grupo o que ele exige. O mesmo código atende os dois, porque a diferença fica na resolução da conexão. O RLS ainda corrige uma fraqueza atual: o isolamento entre clientes do pool deixa de depender de cada desenvolvedor lembrar do filtro.

## Consequências

**Positivas**
- Instituições públicas com banco e bucket próprios, sem fork do código.
- O custo dos clientes do pool não muda.
- Uma consulta sem filtro de organização devolve zero linhas, em vez de vazar dados.

**Negativas**
- O RLS não vale para superusuário nem para o dono da tabela. Hoje todos os serviços usam o usuário `veridit`, que é superusuário no contêiner do PostgreSQL. Os serviços precisam de um usuário de banco próprio, sem esses privilégios, ou de `FORCE ROW LEVEL SECURITY`.
- Hoje a maioria das consultas roda fora de transação, direto no pool. O `SET LOCAL` exige uma transação por requisição, para o `org_id` de uma requisição não vazar para outra que reusa a conexão.
- Um pool de conexões por silo, em cada serviço. Com muitos silos, o número de conexões abertas cresce e pode exigir um PgBouncer.
- A trilha de auditoria é uma cadeia de hash única (`compartilhado.trilha_auditoria`). Com silos, ela vira uma cadeia por banco.
- Mais operação: migrações, backup e monitoramento por silo.

## Requisitos e restrições relacionados

- Demanda do cliente de 01/12/2026, item 3.
- Top 4: Segurança (isolamento) e Auditabilidade.
- LGPD: separação dos dados por controlador.

## Escopo no T3

**Implementar agora**
- RLS em uma tabela, como demonstração: `relatorios.registros`, por uma migração nova do Prisma, com a política por `app.org_id` e `FORCE ROW LEVEL SECURITY`. Como o usuário `veridit` é superusuário e ignora o RLS, a demonstração usa um usuário de banco sem privilégios criado na mesma migração (proposto). Um teste mostra que, com o `app.org_id` de uma organização, os registros de outra não aparecem. O serviço continua usando o `veridit` até o resto desta ADR ser feito.

**Não dá tempo**
- RLS nas outras tabelas: depende da transação por requisição em cada serviço e de um usuário de banco sem superusuário no `docker-compose.yml`.
- Catálogo de inquilinos e `IResolvedorDeConexao`: mexe na injeção do banco de todos os serviços.
- Roteamento para silos (banco e bucket por organização), inclusive o `PrismaClient` por inquilino: sem catálogo não há o que rotear, e testar exige subir mais de um banco no compose.
- Migrações versionadas na contas-api, creditos-api, registro-api (esquema que o captura-worker também usa) e evidencia-api: é reescrever o DDL de quatro serviços em migrações e trocar o boot de cada um.
- Trilha de auditoria por silo: depende do roteamento.
