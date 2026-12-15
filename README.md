# Veridit — Trabalho Final (MATA62, Engenharia de Software I, UFBA)

O **Veridit** registra conteúdo da internet com valor de prova. O usuário informa o endereço de uma página e escolhe entre captura de tela e vídeo. O sistema abre a página num navegador isolado, guarda o que aparece, calcula o hash SHA-256 de cada arquivo e pede um carimbo do tempo a uma autoridade externa. No fim, o usuário recebe um e-mail e pode consultar o registro, baixar um relatório em PDF e baixar um pacote ZIP para conferir a prova fora do sistema.

**Requisitos implementados: 12 de 16 (75%)**, mais o REQ10, além da meta. Veja a [tabela completa](docs/requisitos-implementados.md).

- **Arquitetura de origem:** [documento arquitetural do T2](docs/arquitetura/Documento_Arquitetural_T2_Grupo4.pdf), do Grupo 4 (Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone Vicentine). Este repositório é um fork de [g-barreto00/MATA62-T2](https://github.com/g-barreto00/MATA62-T2).
- **Arquivos do Grupo 4:** `ADR's.md`, `carac_arq.md`, `comp_cand.md`, `diag_comp.md` e `diag_mod.md` ficam na raiz como vieram. Em `ADR's.md` só foi acrescentado, ao final, o status de cada decisão.
- **Desvios da arquitetura:** registrados nas [ADRs](docs/adr/README.md), com a [reavaliação de cada decisão](docs/adr/README.md#reavaliação-das-decisões-trabalho-final).

## Documentos

- [Requisitos implementados](docs/requisitos-implementados.md): os 16 requisitos, com serviço, rota e teste
- [Princípios SOLID](docs/SOLID.md): onde foram usados e por quê
- [ADRs](docs/adr/README.md): decisões, desvios e reavaliação
- [Contratos entre os serviços](docs/contratos.md): rotas, filas e tabelas
- [Resumo dos desvios](docs/desvios-pendentes.md) e [divergências entre o protótipo e o front](docs/design-divergencias.md)

## Equipe

| Papel | Integrante |
|---|---|
| A — Contas + Créditos | Davi Araújo |
| B — Registro e Captura | Guilherme Loiola |
| C — Evidência | Pedro Azevedo |
| D — Registros e Relatórios + Web | João Ferraz |
| E — Infraestrutura, integração, documentação e arquitetura | Cauã Marinho |

## Como rodar

**Pré-requisitos:** Git e Docker Desktop (com Docker Compose). Para o teste ponta a ponta e para desenvolver fora do Docker, também Node.js 22.

```bash
git clone https://github.com/cauaalmeida01/MATA62-T3.git
cd MATA62-T3
cp .env.example .env
docker compose up --build
```

Quando os serviços subirem, abra <http://localhost:8080>. O primeiro build demora mais, porque baixa o Chromium do worker.

**Porta 5432 ocupada?** Ponha `POSTGRES_PORTA_HOST=5433` no `.env` e suba de novo.

Para parar, use `docker compose down`. Os dados ficam guardados nos volumes do Docker.

### Serviços e portas

| Serviço | O que faz | Endereço |
|---|---|---|
| nginx | Porta de entrada: interface web e rotas públicas | <http://localhost:8080> |
| contas-api | Cadastro, login, logout e recuperação de senha | <http://localhost:3001/api/health> |
| creditos-api | Carteira e reserva de créditos | <http://localhost:3002/api/health> |
| registro-api | Pedido de registro | <http://localhost:3003/api/health> |
| captura-worker | Captura de tela e de vídeo; consome a fila `captura` | sem porta |
| evidencia-api | Hash, manifesto, carimbo e armazenamento (interno) | <http://localhost:3004/api/health> |
| relatorios-api | Conclusão, lista, detalhe, PDF e ZIP | <http://localhost:3005/api/health> |
| notificacoes-worker | Envia os e-mails; consome a fila `notificacoes` | sem porta |

| Infraestrutura | Para que serve | Endereço |
|---|---|---|
| Mailpit | **Caixa de entrada de todos os e-mails do sistema** | <http://localhost:8025> |
| RustFS | Armazenamento das evidências (login com `S3_ACCESS_KEY` e `S3_SECRET_KEY`) | <http://localhost:9001> |
| ElasticMQ | Estatísticas das filas | <http://localhost:9325> |
| PostgreSQL | Banco, com um esquema por serviço | `127.0.0.1:5432` |

Mais capacidade de captura: `docker compose up --scale captura-worker=3`.

## Como testar cada requisito

### Pela tela

Siga a ordem: cada passo usa o anterior. Os e-mails nunca saem da sua máquina; leia todos no Mailpit, em <http://localhost:8025>.

| # | Requisito | O que fazer em <http://localhost:8080> | O que deve acontecer |
|---|---|---|---|
| 1 | REQ01 Cadastro | **Criar conta**, com um CPF válido. Advogado precisa informar a OAB | Volta para a entrada com "Conta criada" |
| 2 | REQ03 Login | **Entrar** com e-mail e senha | Abre "Meus registros", com 5 créditos |
| 3 | REQ08 e REQ11 Captura de tela | **Novo registro**, endereço `https://example.com`, um título e a opção **Tela (Screenshot)** | O acompanhamento chega a "Registro concluído", e o saldo cai para 4 |
| 4 | REQ11b E-mail da captura | Abra o Mailpit | Chegou "Sua captura de tela foi concluída" |
| 5 | REQ08 e REQ09 Vídeo | **Novo registro** de novo, com a opção **Vídeo** | O registro conclui, e o saldo cai para 3 |
| 6 | REQ10 E-mail do vídeo | Abra o Mailpit | Chegou "Sua gravação em vídeo foi concluída" |
| 7 | REQ12 Lista | **Meus registros** | Os dois registros aparecem, o mais novo primeiro |
| 8 | REQ13 Detalhe | Abra cada registro | Dados, hashes e carimbo. O vídeo toca na página, e o screenshot aparece |
| 9 | REQ14 Relatório | **Baixar relatório (PDF)** | Baixa o PDF com os mesmos dados e hashes |
| 10 | REQ15 Pacote | **Baixar pacote (ZIP)** | Baixa os arquivos, o manifesto, o carimbo e um `LEIA-ME.txt` que ensina a conferir |
| 11 | REQ04 Logout | **Sair** | Volta para a entrada |
| 12 | REQ02 Recuperar senha | **Esqueci minha senha**, informe o e-mail e abra o link que chegou no Mailpit | A senha nova entra, e a antiga não |

### Pelo teste ponta a ponta

Com o stack no ar:

```bash
npm run e2e
```

O script ([`scripts/e2e.mjs`](scripts/e2e.mjs)) faz o mesmo caminho pelo Nginx, em 10 passos. Cada um imprime `OK` ou `FALHOU`, e o comando sai com código 1 se algum falhar.

| Passo | O que confere | Requisitos |
|---|---|---|
| a | Cadastro, login e saldo inicial | REQ01, REQ03 |
| b | Captura de tela até concluir, com 1 crédito a menos | REQ08, REQ11 |
| c | Lista e detalhe, com modo, hashes e carimbo | REQ12, REQ13 |
| d | Relatório em PDF | REQ14 |
| e | ZIP: os hashes batem com o manifesto, e o `openssl` valida o carimbo | REQ15 |
| f | E-mail da captura de tela | REQ11b |
| g | Vídeo até concluir, arquivo `.webm` só para o dono e e-mail do vídeo | REQ08, REQ09, REQ10, REQ13 |
| h | Registro de outro usuário responde 404 | REQ12 a REQ15 |
| i | Recuperação de senha pelo link do e-mail | REQ02 |
| j | Depois do logout, o token é recusado | REQ04 |

- Precisa de Node.js 22, `unzip` e `openssl`. Não precisa de `npm install`.
- A captura usa <https://example.com>, então a máquina precisa de internet. Se a FreeTSA não responder, a validação do carimbo vira um aviso e o resto segue.
- Cada execução cria três usuários `e2e-...@exemplo.com` e dois registros, e não apaga nada.

### Testes automatizados

```bash
npm install
npm test
```

Rodam sem Docker. Os que precisam de PostgreSQL só rodam com `TEST_DATABASE_URL` definida. O CI roda todos a cada pull request.

## Desenvolvendo fora do Docker

```bash
npm install
docker compose up postgres elasticmq rustfs s3-init mailpit   # só a infraestrutura
npm run start:dev -- contas-api                               # o serviço em que você está trabalhando
```

Front em React (`web/`), com recarga instantânea:

```bash
cd web && npm install
npm run dev        # http://localhost:5173, falando com o back pelo Nginx (docker compose up)
npm run dev:mock   # sem back nenhum: API falsa em memória, para trabalhar nas telas
```

Fora do Docker, troque nos endereços do `.env` os nomes `postgres`, `elasticmq`, `rustfs`, `mailpit` e `*-api` por `localhost` (com as portas da tabela acima).

## Arquitetura

![Topologia do Veridit no Trabalho Final](docs/arquitetura/topologia-final.png)

Estilo baseado em serviços (ADR-005 do Grupo 4) rodando na infraestrutura local da [ADR-006](docs/adr/ADR-006-infraestrutura-local.md). Em laranja, o que entrou no Trabalho Final. O serviço novo é o **notificacoes-worker**: consome a fila `notificacoes`, busca o contato do usuário na contas-api e envia o e-mail pelo Mailpit ([ADR-016](docs/adr/ADR-016-notificacoes-por-fila.md)).

A figura é gerada por `python3 docs/arquitetura/gerar-topologia-final.py docs/arquitetura/topologia-final.svg`. A do Trabalho III continua em [`topologia-t3.png`](docs/arquitetura/topologia-t3.png).

## Estrutura

```
apps/
  contas-api/            Serviço Contas (01 Cadastro, 02 Acesso e Sessão)
  creditos-api/          Serviço Créditos e Pagamentos (07 Controle de Créditos)
  registro-api/          Serviço Registro e Captura (09 Solicitação de Registro)
  captura-worker/        Serviço Registro e Captura (10 Captura), consome a fila captura
  evidencia-api/         Serviço Evidência (11 a 14 e 20, interno)
  relatorios-api/        Serviço Registros e Relatórios (15 Conclusão, 16 Relatório, 17 Zip, 18 Consulta)
  notificacoes-worker/   Serviço Notificações (08 E-mail), consome a fila notificacoes
web/                     Front em React + Vite + Tailwind (servido pelo Nginx)
libs/
  compartilhado/         autorização, erros de domínio, health e porta de notificações
  infra/                 bancos PostgreSQL, trilha de auditoria, tokens revogados e publicador da fila
infra/                   configuração do ElasticMQ e do Nginx
scripts/                 teste ponta a ponta
docs/                    ADRs, contratos, requisitos, SOLID e o documento do T2
```

## Como trabalhamos no Git

- A `main` é protegida: entra só por pull request com 1 aprovação.
- Uma branch por frente de trabalho: `feature/contas`, `feature/creditos`, `feature/captura`, `feature/evidencia`, `feature/relatorios`, `feature/web`, `feature/infra`.
- Mudou um contrato entre serviços? Atualize `docs/contratos.md` no mesmo pull request.
- Precisa mudar a arquitetura? Anote em `docs/desvios-pendentes.md`, combine com o Grupo 4 e registre uma ADR nova em `docs/adr/`.

## Estado atual

Em 15/12/2026, o fluxo completo funciona de ponta a ponta:

1. Cadastro, login, logout e recuperação de senha por e-mail.
2. Pedido de registro em tela ou vídeo: reserva 1 crédito e entra na fila.
3. O worker captura a página, a evidência é selada (SHA-256, manifesto, carimbo RFC 3161 da FreeTSA e RustFS com Object Lock) e o registro é concluído, descontando o crédito.
4. O dono recebe um e-mail e vê o registro na lista e no detalhe, com o vídeo ou o screenshot.
5. Relatório em PDF e pacote ZIP para baixar.

Se a captura falhar 3 vezes, o crédito volta e o usuário é avisado por e-mail.

**Ficou fora:** compra de créditos, pagamento e e-mail da compra (REQ05, REQ06 e REQ07), porque um gateway real exige conta, credenciais e dinheiro. Cada conta começa com 5 créditos de teste.

**Limites conhecidos:**

- A FreeTSA não é credenciada na ICP-Brasil. Se ela não responder, o horário vem do relógio do servidor e o registro avisa isso.
- O vídeo é conduzido pelo sistema, e não pelo usuário ([ADR-017](docs/adr/ADR-017-gravacao-de-video-automatica.md)).
- As ADR-011 a ADR-015 (organizações e instalação no cliente) são propostas e não estão no código.
