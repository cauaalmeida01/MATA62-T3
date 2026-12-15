# Requisitos implementados

Implementação sobre a arquitetura baseada em serviços do Grupo 4 ([documento do T2](arquitetura/Documento_Arquitetural_T2_Grupo4.pdf)).

**Resultado: 12 de 16 requisitos funcionais (75%).** O enunciado pede de 70% a 80%.

Contamos 16 porque o documento de requisitos tem dois REQ11: concluir a captura de tela (REQ11) e confirmar a captura por e-mail (REQ11b).

O **REQ10** também funciona e foi implementado além da meta. Com ele seriam 13 de 16 (81%). A equipe decide com o professor se ele entra na conta.

| Etapa | Requisitos | Total |
|---|---|---|
| Trabalho III | REQ01, REQ03, REQ04, REQ08, REQ11, REQ12, REQ13 | 7 de 16 (44%) |
| Trabalho Final | + REQ02, REQ09, REQ11b, REQ14, REQ15 | 12 de 16 (75%) |
| Além da meta | + REQ10 | 13 de 16 (81%) |

## Os 16 requisitos

A coluna "Componente" usa a numeração do documento do Grupo 4. Na coluna "Teste", cada letra é um passo do `npm run e2e` ([`scripts/e2e.mjs`](../scripts/e2e.mjs)). Os arquivos `.spec.ts` estão listados [mais abaixo](#onde-estão-os-testes).

### Implementados (12)

| Requisito | O que o sistema faz | Serviço | Componente | Rota ou fila | Teste |
|---|---|---|---|---|---|
| REQ01 Cadastrar usuário | Cadastra advogado (OAB obrigatória) ou usuário comum e cria a carteira com `CREDITOS_INICIAIS` | contas-api, creditos-api | 01, 07 | `POST /api/contas` | `contas-api.spec.ts`; e2e **a** |
| REQ02 Recuperar senha | Manda por e-mail um link de uso único, válido por 30 minutos, e troca a senha. A resposta ao pedido é sempre 202, exista ou não a conta | contas-api, notificacoes-worker | 02, 08 | `POST /api/senhas/recuperacao`, `POST /api/senhas/redefinicao`, fila `notificacoes` | `contas-api.spec.ts`, `senhas.controller.spec.ts`, `recuperacao-senha-postgres.spec.ts`; e2e **i** |
| REQ03 Logar no sistema | Devolve um JWT HS256 (`sub`, `jti`, `tipo`, `iat`, `exp`) | contas-api | 02 | `POST /api/sessoes` | `contas-api.spec.ts`; e2e **a** |
| REQ04 Sair do sistema | Revoga o token, e os serviços passam a recusá-lo (403) | contas-api e biblioteca `compartilhado` | 02 | `DELETE /api/sessoes/atual` | `contas-api.spec.ts`, `autorizacao.spec.ts`; e2e **j** |
| REQ08 Iniciar registro de conteúdo | Recebe URL, título e modo (tela ou vídeo), reserva 1 crédito, publica na fila e responde 202 | registro-api, creditos-api | 07, 09 | `POST /api/solicitacoes`, `GET /api/solicitacoes/:id`, fila `captura` | `registro-api.spec.ts`, `creditos-api.spec.ts`; e2e **b** e **g** |
| REQ09 Concluir gravação de conteúdo (vídeo) | O worker abre a página, rola até o fim gravando um `.webm`, sela a evidência e conclui o registro. O vídeo toca no detalhe ([ADR-017](adr/ADR-017-gravacao-de-video-automatica.md)) | captura-worker, evidencia-api, relatorios-api, creditos-api | 07, 10 a 15, 20 | fila `captura` (`modo: VIDEO`), rotas internas | `captura-worker.spec.ts`, `evidencia-api.spec.ts`; e2e **g** |
| REQ11 Concluir captura de tela | Captura a página (screenshot e HAR), sela a evidência (SHA-256, manifesto, carimbo RFC 3161, Object Lock) e conclui o registro, efetivando o crédito | captura-worker, evidencia-api, relatorios-api, creditos-api | 07, 10 a 15, 20 | fila `captura` (`modo: TELA`), rotas internas | `captura-worker.spec.ts`, `evidencia-api.spec.ts`, `concluir-registro.spec.ts`; e2e **b** |
| REQ11b Confirmar a captura de tela por e-mail | Avisa o dono que a captura terminou, com o hash do manifesto e o link do registro ([ADR-016](adr/ADR-016-notificacoes-por-fila.md)) | relatorios-api, notificacoes-worker, contas-api | 08 | fila `notificacoes` (`REGISTRO_CONCLUIDO`), `GET /api/internal/usuarios/:id/contato` | `avisar-conclusao.spec.ts`, `notificacoes-worker.spec.ts`; e2e **f** |
| REQ12 Listar registros realizados | Lista os registros do usuário do token, mais novos primeiro | relatorios-api | 18 | `GET /api/registros` | `consultar-registros.spec.ts`, `registros.controller.spec.ts`; e2e **c** e **h** |
| REQ13 Visualizar detalhes do registro | Mostra URL, modo, início, fim, arquivos, hashes, carimbo e o vídeo ou o screenshot. Registro de outro usuário responde 404 | relatorios-api | 18 | `GET /api/registros/:id`, `GET /api/registros/:id/arquivos/:nome` | `consultar-registros.spec.ts`, `registros.controller.spec.ts`; e2e **c**, **g** e **h** |
| REQ14 Gerar relatório | Gera um PDF com os dados do registro, os hashes, o carimbo e a miniatura do screenshot. Avisa quando o carimbo é do relógio local | relatorios-api | 16 | `GET /api/registros/:id/relatorio.pdf` | `gerar-relatorio.spec.ts`, `pdfkit-gerador-relatorio.spec.ts`, `registros.controller.spec.ts`; e2e **d** e **h** |
| REQ15 Gerar zip | Gera um ZIP com os arquivos originais, o manifesto, o carimbo (quando é da FreeTSA) e um `LEIA-ME.txt` que ensina a conferir | relatorios-api, evidencia-api | 17 | `GET /api/registros/:id/pacote.zip` | `pacote-zip.service.spec.ts`, `evidencia-api.spec.ts`; e2e **e** e **h** |

### Implementado além da meta (1)

| Requisito | O que o sistema faz | Serviço | Componente | Rota ou fila | Teste |
|---|---|---|---|---|---|
| REQ10 Confirmar a gravação de vídeo por e-mail | Usa o mesmo evento do REQ11b. O campo `modo` muda o assunto e o texto: "Sua gravação em vídeo foi concluída" | relatorios-api, notificacoes-worker, contas-api | 08 | fila `notificacoes` (`REGISTRO_CONCLUIDO`, `modo: VIDEO`) | `avisar-conclusao.spec.ts`, `notificacoes-worker.spec.ts`; e2e **g** |

### Fora (3)

| Requisito | Componente | Motivo |
|---|---|---|
| REQ05 Comprar créditos | 03, 04 | Só faz sentido com o pagamento. O saldo inicial (`CREDITOS_INICIAIS`, 5) cobre a demonstração |
| REQ06 Efetuar pagamento | 05, 06 | Um gateway real (Mercado Pago ou Pix) exige conta, credenciais e dinheiro |
| REQ07 Confirmar a compra por e-mail | 08 | É o e-mail da compra. Sem compra, não há o que confirmar |

## Atributos de qualidade

- **Segurança:** só usuários cadastrados acessam. Todas as rotas públicas exigem o token, menos cadastro, login e recuperação de senha. Cada serviço valida o token e confere o dono do recurso.
- **Confiabilidade:** o crédito é reservado no pedido e só é descontado se a captura concluir. Depois de 3 falhas, volta para o usuário.
- **Auditabilidade:** cada arquivo tem SHA-256, e o manifesto tem carimbo RFC 3161. O ZIP permite conferir tudo fora do sistema.

## Onde estão os testes

| Arquivo | Pasta |
|---|---|
| `contas-api.spec.ts`, `recuperacao-senha-postgres.spec.ts` | `apps/contas-api/src` |
| `senhas.controller.spec.ts` | `apps/contas-api/src/apresentacao` |
| `creditos-api.spec.ts`, `creditos-concorrencia.spec.ts` | `apps/creditos-api/src` |
| `registro-api.spec.ts` | `apps/registro-api/src` |
| `captura-worker.spec.ts` | `apps/captura-worker/src` |
| `evidencia-api.spec.ts`, `evidencia-postgres.spec.ts` | `apps/evidencia-api/src` |
| `concluir-registro.spec.ts`, `avisar-conclusao.spec.ts`, `consultar-registros.spec.ts`, `gerar-relatorio.spec.ts`, `pacote-zip.service.spec.ts` | `apps/relatorios-api/src/aplicacao` |
| `pdfkit-gerador-relatorio.spec.ts` | `apps/relatorios-api/src/infra` |
| `registros.controller.spec.ts` | `apps/relatorios-api/src/entrada` |
| `notificacoes-worker.spec.ts` | `apps/notificacoes-worker/src` |
| `autorizacao.spec.ts` | `libs/compartilhado/src/autorizacao` |

`npm test` roda sem banco. Os testes que precisam de PostgreSQL de verdade só rodam com `TEST_DATABASE_URL` definida, como no CI.

Para ver cada requisito pela tela, siga o [roteiro do README](../README.md#como-testar-cada-requisito).
