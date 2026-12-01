# ADR-011 — Organizações, membros e papéis

- **Status:** Proposta
- **Data:** 01/12/2026
- **ADR afetada:** complementa a ADR-007 (autenticação própria) e, por ela, a ADR-001 do T2 (controle de acesso)

## Contexto

A nova demanda do cliente traz grandes escritórios de advocacia e instituições públicas, sem deixar de atender os usuários individuais. Cada organização terá vários usuários com papéis diferentes: quem administra, quem faz registros e quem só consulta.

Hoje o sistema só conhece o usuário. A contas-api tem a tabela `contas.usuarios`, e o JWT (ADR-007) leva `sub`, `jti`, `tipo` (`ADVOGADO` ou `COMUM`), `iat` e `exp`. Nenhum campo diz a que organização o usuário pertence nem o que ele pode fazer. Cada serviço confere apenas se o recurso é do usuário do token.

## Decisão

- A **contas-api** ganha duas entidades novas (propostas): **Organizacao** (`id`, `nome`, `tipo`, `criada_em`) e **Membro** (`organizacao_id`, `usuario_id`, `papel`, `criado_em`), no esquema `contas`.
- Três papéis fixos:

  | Papel | Pode |
  |---|---|
  | `ADMIN` | Tudo que o `REGISTRADOR` pode, e gerenciar membros e papéis |
  | `REGISTRADOR` | Pedir registros e consultar os da organização |
  | `CONSULTA` | Só consultar registros, detalhes e saldo da organização |

- O JWT ganha dois campos: `org` (id da organização) e `papel`. O login emite o token para a organização do usuário. Um usuário em mais de uma organização escolhe qual no login (proposto).
- A biblioteca `compartilhado` ganha um **guard de papel** ao lado do `JwtAuthGuard` (proposto: decorador `@Papeis('ADMIN', 'REGISTRADOR')` e `PapelGuard`). O guard lê o `papel` que o `JwtAuthGuard` já colocou na requisição.
- Regras por rota:
  - `POST /api/solicitacoes` exige `REGISTRADOR` ou `ADMIN`;
  - as consultas (`GET /api/solicitacoes/:id`, `GET /api/registros`, `GET /api/registros/:id`, `GET /api/creditos/saldo`) aceitam qualquer papel;
  - as rotas de membros (propostas, em `/api/organizacoes/:id/membros`) exigem `ADMIN`.
- O **usuário individual vira uma organização de um membro só**, com papel `ADMIN`. O cadastro (`POST /api/contas`) cria o usuário, a organização e o membro na mesma transação. Assim existe um caminho único no código, sem `if` para "é organização ou é pessoa".

## Alternativas consideradas

1. **Permissões granulares por atributo (ABAC)**, com uma tabela de permissões por ação e recurso. Descartada por agora: a demanda cita três papéis, e uma tabela de permissões exige tela de gestão e testes de combinação que ninguém pediu. Se surgirem papéis novos, o guard de papel continua sendo o ponto de entrada.
2. **Manter usuário e organização como fluxos separados.** Descartada: cada consulta e cada reserva teria dois caminhos (dono é usuário ou dono é organização), e a checagem de acesso, que a ADR-001 manda repetir em cada serviço, dobraria.
3. **Provedor externo de identidade (Keycloak).** Descartada de novo, pelo mesmo motivo da ADR-007: um contêiner pesado e a configuração de realms e grupos custam mais que duas tabelas e um guard. Se a instituição exigir integração com o diretório dela (LDAP, SSO), a porta `IEmissorToken` permite trocar o emissor depois.

## Justificativa

Papéis fixos no token resolvem a demanda sem uma chamada extra à contas-api em cada requisição: o guard decide só com o que está no JWT, como o `JwtAuthGuard` já faz. Tratar o usuário individual como organização de um membro mantém um único modelo de dono para créditos e registros, que a ADR-012 usa.

## Consequências

**Positivas**
- Um único caminho de autorização para individuais, escritórios e instituições.
- O guard de papel é declarativo e fica visível na rota.
- Nenhum serviço precisa consultar a contas-api para saber o papel.

**Negativas**
- Mudar o papel de alguém só vale no próximo login: o token antigo guarda o papel anterior até expirar (1 hora no `.env.example`) ou até o logout. Remover um membro deve revogar os tokens dele.
- O token cresce dois campos, e o segredo HS256 continua compartilhado por todos os serviços (risco já registrado na ADR-007).
- O campo `tipo` (`ADVOGADO` ou `COMUM`) continua no usuário. Ele não é papel e não deve ser usado para autorizar.

## Requisitos e restrições relacionados

- Demanda do cliente de 01/12/2026, item 1.
- Top 4: Segurança.
- REQ01 (cadastro), REQ03 (login), REQ08 (pedido de registro), REQ12 e REQ13 (consultas).

## Escopo no T3

**Implementar agora**
- Campos `org` e `papel` no `PayloadJwt` e no `UsuarioAutenticado` da biblioteca `compartilhado`, emitidos pela contas-api.
- `@Papeis(...)` e `PapelGuard` na biblioteca `compartilhado`, aplicados em `POST /api/solicitacoes`.
- Trocar o guard próprio da registro-api (`apps/registro-api/src/apresentacao/jwt-auth.guard.ts`) pelo `JwtAuthGuard` da biblioteca. É pré-requisito do item anterior: hoje a registro-api tem uma cópia do guard, com outro `UsuarioAutenticado`, e o guard de papel precisa ler o da biblioteca.
- Tabelas `contas.organizacoes` e `contas.membros`, com o cadastro criando a organização individual com papel `ADMIN`.

**Não dá tempo**
- Telas e rotas de gestão de membros: exigem front novo e testes de permissão que não cabem na aula.
- Convite de membros por e-mail: depende do serviço de Notificações, que não existe na nossa sprint do T3.
- Escolha de organização no login para quem pertence a mais de uma: exige mudar o fluxo de login no front.
- Revogar os tokens de um membro removido: exige guardar quais `jti` cada usuário tem ativos.
