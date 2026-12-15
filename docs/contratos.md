# Contratos entre os serviços

> **Proposta para revisão do grupo.** Cada um confere a parte do seu serviço antes de abrir a branch. Mudou algum contrato depois? Atualize este arquivo no mesmo pull request.

Os serviços e componentes seguem o documento do Grupo 4 (`docs/arquitetura/Documento_Arquitetural_T2_Grupo4.pdf`). Os números entre parênteses são os componentes desse documento.

## 1. Regras gerais

- O front só fala com o Nginx (`http://localhost:8080`), que encaminha as **rotas públicas**.
- Os serviços conversam entre si pelas **rotas internas** `/api/internal/*`, direto pela rede do Docker. O Nginx não expõe essas rotas.
- Todas as rotas usam o prefixo `/api`. Todo serviço HTTP responde `GET /api/health`.
- **Banco compartilhado** (ADR-005 do T2), com **um esquema PostgreSQL por serviço**. Nenhum serviço lê ou escreve no esquema de outro: precisou de um dado de outro serviço, chama a rota dele.
- Regra de negócio não lança erro HTTP: lança um erro de domínio (`libs/compartilhado/src/erros`), e o filtro comum converte (seção 5).

## 2. Rotas públicas (passam pelo Nginx)

Todas, menos cadastro, login e recuperação de senha, exigem `Authorization: Bearer <token>` e só devolvem dados do próprio usuário.

| Método e rota | Serviço | REQ | O que faz |
|---|---|---|---|
| `POST /api/contas` | contas-api | REQ01 | `{ nome, email, senha (mín. 8), tipo: "ADVOGADO" \| "COMUM", cpf, oab?, telefone? }` → `201 { id, nome, email, tipo }`; OAB obrigatória para advogado; e-mail ou CPF repetido → `409` |
| `POST /api/sessoes` | contas-api | REQ03 | `{ email, senha }` → `201 { token, expiraEm }`; credenciais erradas → `403 ACESSO_NEGADO` |
| `DELETE /api/sessoes/atual` | contas-api | REQ04 | Logout: revoga o token atual → `204` |
| `POST /api/senhas/recuperacao` | contas-api | REQ02 | `{ email }` → **sempre** `202`, exista ou não a conta. Se existir, gera um token de 32 bytes (o banco guarda só o SHA-256), válido por 30 min e de uso único, e publica `RECUPERACAO_SENHA` na fila `notificacoes` com o link `WEB_URL/nova-senha?token=...` |
| `POST /api/senhas/redefinicao` | contas-api | REQ02 | `{ token, novaSenha (mín. 8) }` → `204`; token inexistente, vencido ou já usado → `422 REGRA_VIOLADA` (mesma mensagem para os três). Ao trocar, os outros links abertos do usuário deixam de valer |
| `GET /api/creditos/saldo` | creditos-api | — | `{ disponivel, reservado }` |
| `POST /api/solicitacoes` | registro-api | REQ08 | `{ url, titulo, modo: "TELA" \| "VIDEO" }` → `202 { solicitacaoId, status: "PENDENTE" }` |
| `GET /api/solicitacoes/:id` | registro-api | REQ08 | Status: `PENDENTE`, `PROCESSANDO`, `CONCLUIDA` ou `FALHOU` |
| `GET /api/registros` | relatorios-api | REQ12 | Lista os registros concluídos do usuário, mais novos primeiro: `[{ id, url, titulo, modo, inicio, fim, carimbo: { fonte, horario }, criadoEm }]`; `modo` é `TELA` ou `VIDEO` |
| `GET /api/registros/:id` | relatorios-api | REQ13 | Os campos da lista + `solicitacaoId`, `evidenciaId`, `manifestoSha256`, `arquivos: [{ nome, tipo, sha256, tamanhoBytes }]`. Registro de outro usuário responde `404` |
| `GET /api/registros/:id/relatorio.pdf` | relatorios-api | REQ14 | `200 application/pdf` (`Content-Disposition: attachment; filename="relatorio-:id.pdf"`, `Cache-Control: no-store`) com os dados do REQ13 + modo e duração, miniatura do screenshot e aviso quando o carimbo é `RELOGIO_LOCAL`. Sem CPF, telefone ou qualquer dado do dono. Mesma checagem de dono do REQ13: registro de outro usuário responde `404` |
| `GET /api/registros/:id/arquivos/:nome` | relatorios-api | REQ13 | Um arquivo da evidência, em stream, para o detalhe mostrar o vídeo e o screenshot. `Content-Type` pelo tipo (`VIDEO` → `video/webm`, `TELA` → `image/png`, `HAR` → `application/json`, `HTML` → `text/html`), `Content-Disposition: inline`, `Cache-Control: no-store`. Só nomes listados em `arquivos` do detalhe: `manifesto.json`, `carimbo.tst` e qualquer outro nome respondem `404`, assim como registro de outro usuário |
| `GET /api/registros/:id/pacote.zip` | relatorios-api | REQ15 | Baixa ZIP autenticado com os arquivos originais em `arquivos/`, `manifesto.json`, `carimbo.tst` quando houver token RFC 3161 e `LEIA-ME.txt`. Registro de outro usuário responde `404` |

## 3. Rotas internas (só entre serviços)

| Método e rota | Serviço | Quem chama | Corpo e resposta |
|---|---|---|---|
| `POST /api/internal/carteiras` | creditos-api | contas-api, no cadastro e no login | `{ userId }` → `201 { userId, disponivel, reservado }` com `CREDITOS_INICIAIS`; se já existe → `200` sem dar créditos de novo |
| `POST /api/internal/reservas` | creditos-api | registro-api | `{ userId, solicitacaoId, quantidade: 1 }` → `201 { reservaId }`; sem saldo → `402 CREDITOS_INSUFICIENTES`; sem carteira → `404`; mesma `solicitacaoId` de novo → `201` com a mesma `reservaId` |
| `POST /api/internal/reservas/:id/efetivar` | creditos-api | relatorios-api | `200 { reservaId, status: "EFETIVADA" }`; se já efetivada → `200` (idempotente); se liberada → `409`; inexistente → `404` |
| `POST /api/internal/reservas/:id/liberar` | creditos-api | captura-worker (DLQ) e reconciliação | corpo opcional `{ motivo }` → `200 { reservaId, status: "LIBERADA" }`; se já liberada → `200`; se efetivada → `409`; inexistente → `404` |
| `POST /api/internal/evidencias` | evidencia-api | captura-worker | Cabeçalho obrigatório: `x-internal-api-key` (valor de `EVIDENCIA_INTERNAL_KEY`). `multipart/form-data`: `metadados` (JSON abaixo) + arquivos repetidos no campo `arquivos`; tipos aceitos: `TELA`, `VIDEO` (`video/webm`), `HAR` e `HTML` → `201` com o pacote selado |
| `GET /api/internal/evidencias/:solicitacaoId/arquivos/:nome` | evidencia-api | relatorios-api | Cabeçalho obrigatório `x-internal-api-key`. Recupera por streaming o arquivo original, `manifesto.json` ou `carimbo.tst`. Acesso somente pela rede interna Docker. |
| `POST /api/internal/registros/:solicitacaoId/conclusao` | relatorios-api | captura-worker | `{ userId, reservaId, url, titulo, modo, inicio, fim, pacote }` → `201 { registroId }`; repetida → `200` com o mesmo `registroId`. `modo` é `TELA` ou `VIDEO` (outro valor → `400`); se faltar (mensagem antiga na fila), é deduzido dos arquivos do pacote. Depois de concluir, publica `REGISTRO_CONCLUIDO` na fila `notificacoes` (seção 4) |
| `GET /api/internal/usuarios/:id/contato` | contas-api | notificacoes-worker | `200 { nome, email }`; usuário inexistente (ou id que não é UUID) → `404 NAO_ENCONTRADO`. Só nome e e-mail: nada de CPF, OAB ou telefone |

Metadados enviados com as evidências:

```json
{
  "solicitacaoId": "uuid",
  "userId": "uuid",
  "url": "https://exemplo.com/post",
  "inicio": "2026-11-12T13:00:00.000Z",
  "fim": "2026-11-12T13:01:10.000Z"
}
```

Pacote selado devolvido pela evidencia-api:

```json
{
  "evidenciaId": "uuid",
  "manifestoSha256": "hex",
  "carimbo": { "fonte": "FREETSA", "horario": "2026-11-12T13:01:11Z", "tokenBase64": "..." },
  "arquivos": [
    { "nome": "tela-1.png", "tipo": "TELA", "sha256": "hex", "tamanhoBytes": 123456, "chave": "evidencias/<id>/tela-1.png" }
  ]
}
```

`carimbo.fonte` é `FREETSA` ou `RELOGIO_LOCAL`, quando a FreeTSA não responde. O relatório precisa mostrar qual foi usada. O pacote ZIP inclui o token RFC 3161 como `carimbo.tst` somente quando a fonte é `FREETSA`; o armazenamento histórico usa a chave `carimbo.tst`.

## 4. Filas (ElasticMQ, API do SQS)

### 4.1 Fila `captura`

- Fila `captura`: depois de **3 recebimentos sem confirmação**, a mensagem vai sozinha para `captura-dlq` (`infra/elasticmq/elasticmq.conf`).
- O worker só apaga a mensagem (confirma) depois que a conclusão respondeu com sucesso.
- O consumidor da `captura-dlq` libera a reserva, marca a solicitação como `FALHOU` e publica `REGISTRO_FALHOU` na fila `notificacoes`.
- O job de reconciliação libera reservas `RESERVADA` há mais de 15 minutos sem solicitação em andamento. Isso cobre a falha entre gravar a solicitação e publicar na fila.

Mensagem publicada pela registro-api:

```json
{
  "versao": 1,
  "solicitacaoId": "uuid",
  "reservaId": "uuid",
  "userId": "uuid",
  "url": "https://exemplo.com/post",
  "titulo": "Post ofensivo",
  "modo": "TELA",
  "solicitadoEm": "2026-11-12T13:00:00.000Z"
}
```

### 4.2 Fila `notificacoes` (ADR-016)

- Qualquer serviço publica pela porta `IPublicadorNotificacao` (`libs/compartilhado/src/notificacoes`), com o adaptador `SqsPublicadorNotificacao` (`libs/infra/src/notificacoes`). Quem publica não conhece SQS nem SMTP.
- O **notificacoes-worker** consome, escolhe o modelo de e-mail pelo `tipo` e envia pelo SMTP (Mailpit no T3, `http://localhost:8025`).
- Depois de **3 recebimentos sem confirmação**, a mensagem vai para `notificacoes-dlq`. Ninguém consome essa DLQ: ela fica para inspeção.
- **Idempotência:** o worker grava cada `eventoId` enviado em `notificacoes.enviadas` e confirma sem reenviar um `eventoId` repetido. Quem pode publicar o mesmo fato duas vezes usa `eventoIdDeterministico(tipo, chave)`.
- **Falha ao publicar nunca desfaz a operação de quem publica:** a conclusão do registro e a liberação do crédito continuam valendo, e o erro vai para o log.

Mensagem:

```json
{
  "eventoId": "uuid",
  "tipo": "REGISTRO_CONCLUIDO",
  "usuarioId": "uuid",
  "email": "opcional@exemplo.com",
  "dados": {}
}
```

- `usuarioId` ou `email` é obrigatório. Se vier `email`, ele é usado direto; senão o worker busca nome e e-mail em `GET /api/internal/usuarios/:id/contato`.
- `tipo` e `dados` de cada evento:

| `tipo` | Quem publica | `eventoId` | Destinatário | `dados` |
|---|---|---|---|---|
| `REGISTRO_CONCLUIDO` (REQ11b e REQ10) | relatorios-api, ao concluir o registro | derivado do `registroId` | `usuarioId` do dono | `{ registroId, url, titulo, modo, concluidoEm, tipoCarimbo, hashManifesto }`; o `modo` (`TELA` ou `VIDEO`) muda o assunto e o texto, e o e-mail traz o link `WEB_URL/registros/:id` |
| `REGISTRO_FALHOU` | captura-worker, no consumidor da `captura-dlq` | derivado do `solicitacaoId` | `usuarioId` do dono | `{ solicitacaoId, url, titulo, motivo }`; o e-mail resume o motivo e avisa que o crédito foi devolvido |
| `RECUPERACAO_SENHA` (REQ02) | contas-api | aleatório (`randomUUID()`) | `email` direto, sem `usuarioId` | `{ link }`; o e-mail diz que o link vale 30 minutos |

## 5. Autenticação e formato de erro

**Token JWT** (HS256, segredo `JWT_SECRET`, validade `JWT_EXPIRA_EM`), emitido pela contas-api:

| Campo | Conteúdo |
|---|---|
| `sub` | id do usuário |
| `jti` | id único do token, usado no logout |
| `tipo` | `ADVOGADO` ou `COMUM` |
| `iat`, `exp` | emissão e expiração |

A validação fica na biblioteca `compartilhado` (pacote "autorização" da Figura 3 do T2) e roda em cada serviço, como pede a ADR-001 do T2. O logout grava o `jti` em `compartilhado.tokens_revogados`, que a mesma biblioteca consulta.

**Erro**, em todos os serviços:

```json
{ "erro": { "codigo": "CREDITOS_INSUFICIENTES", "mensagem": "Sem créditos disponíveis" }, "caminho": "/api/solicitacoes", "horario": "2026-11-12T13:00:00.000Z" }
```

| Código | HTTP |
|---|---|
| `DADOS_INVALIDOS` | 400 |
| `CREDITOS_INSUFICIENTES` | 402 |
| `ACESSO_NEGADO` | 403 |
| `NAO_ENCONTRADO` | 404 |
| `CONFLITO` | 409 |
| `REGRA_VIOLADA` | 422 |
| `ERRO_INTERNO` | 500 |

## 6. Tabelas por esquema

| Esquema (dono) | Tabela | Colunas principais |
|---|---|---|
| `contas` (contas-api) | `usuarios` | `id`, `nome`, `email` (único), `senha_hash`, `tipo`, `cpf_cifrado`, `cpf_hash` (único), `oab`, `telefone`, `criado_em` |
| `creditos` (creditos-api) | `carteiras` | `user_id` (PK), `disponivel`, `reservado`, `atualizado_em` |
| `creditos` | `reservas` | `id`, `user_id`, `solicitacao_id`, `quantidade`, `status` (`RESERVADA`, `EFETIVADA`, `LIBERADA`), `criada_em`, `encerrada_em` |
| `registro` (registro-api e captura-worker) | `solicitacoes` | `id`, `user_id`, `url`, `titulo`, `modo`, `status`, `reserva_id`, `ultimo_erro`, `criada_em`, `atualizada_em` |
| `evidencia` (evidencia-api) | `evidencias` | `id`, `solicitacao_id`, `manifesto_sha256`, `carimbo_fonte`, `carimbo_horario`, `carimbo_token`, `criada_em` |
| `evidencia` | `arquivos` | `id`, `evidencia_id`, `nome`, `tipo`, `sha256`, `tamanho_bytes`, `chave` |
| `relatorios` (relatorios-api) | `registros` | `id`, `solicitacao_id` (único), `user_id`, `reserva_id`, `url`, `titulo`, `modo` (default `TELA`), `inicio`, `fim`, `evidencia_id`, `manifesto_sha256`, `carimbo_fonte`, `carimbo_horario`, `criado_em`; somente inclusão |
| `relatorios` | `registro_arquivos` | `id`, `registro_id`, `nome`, `tipo`, `sha256`, `tamanho_bytes`, `chave`; cópia dos arquivos do pacote selado, para o REQ13 não depender da evidencia-api |
| `notificacoes` (notificacoes-worker) | `enviadas` | `evento_id` (PK), `tipo`, `enviado_em`; um registro por e-mail enviado (idempotência) |
| `compartilhado` (biblioteca) | `tokens_revogados` | `jti` (PK), `expira_em` |
| `compartilhado` (biblioteca) | `trilha_auditoria` | `id`, `user_id`, `acao`, `entidade_id`, `dados` (JSON), `hash_anterior`, `hash` (único), `criado_em`; somente inclusão |

**Acesso ao banco, como está implementado:**

- **contas-api, creditos-api, registro-api e notificacoes-worker:** driver `pg` com a classe base `BancoPostgres` (`libs/infra`). Cada serviço cria o próprio esquema ao subir, com `CREATE ... IF NOT EXISTS` (DDL no `*-database.service.ts` de cada um).
- **relatorios-api:** Prisma 6, com `apps/relatorios-api/prisma/schema.prisma` e migrações versionadas em `apps/relatorios-api/prisma/migrations`, aplicadas ao subir o contêiner (`infra/docker/iniciar.sh`). Usa `DATABASE_URL_RELATORIOS` (terminada em `?schema=relatorios`), para a tabela `_prisma_migrations` ficar no próprio esquema. Para consultar `compartilhado.tokens_revogados` (logout), usa o mesmo `BancoPostgres` + `PostgresTokensRevogados` dos outros serviços.

## 7. Pacote de preservação (REQ15)

A geração do ZIP fica isolada em `PacoteZipService`, que depende da porta `IEvidenciaArquivosClient`; `EvidenciaArquivosClientHttp` concentra a comunicação HTTP e recebe URL/chave pela raiz de composição. Na `evidencia-api`, `ObterArquivoEvidenciaUseCase` resolve os metadados e o objeto no storage, mantendo o controller restrito à autenticação interna e à resposta HTTP.

A rota pública `GET /api/registros/:id/pacote.zip` autentica o usuário e valida a propriedade do registro antes de iniciar o ZIP. A `relatorios-api` não consulta o schema `evidencia` nem o RustFS: recupera cada objeto pela rota interna da `evidencia-api`, autenticada por `x-internal-api-key`. O ZIP contém os bytes originais, o manifesto e, quando emitido por autoridade RFC 3161, o token de carimbo. O `LEIA-ME.txt` orienta a conferência SHA-256 e a validação OpenSSL. A rota interna não é publicada pelo Nginx.
