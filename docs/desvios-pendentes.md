# Desvios da arquitetura do T2

**Situação em 15/12/2026: nenhum desvio em aberto no código.** Todos têm ADR ou foram resolvidos. Falta só levar ao Grupo 4 as decisões do Trabalho Final (ADR-016 e ADR-017).

> **Este arquivo não é uma ADR.** As ADRs estão em [`docs/adr/`](adr/README.md). Aqui fica o resumo dos desvios e os pontos que surgirem daqui em diante.

## Situação

- **10/11/2026, em sala:** a equipe do T3 acordou os desvios abaixo com a equipe autora da arquitetura (Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone Vicentine).
- **Registro do acordo:** Issue "Desvios de implementação acordados com o Grupo 4 (10/11/2026)" neste repositório.
- **16/11/2026:** ADR-006 a ADR-010 escritas e commitadas, e o status das ADRs do T2 atualizado em `ADR's.md`. A sessão supervisionada de 12/11 não aconteceu, e o professor autorizou registrar as ADRs fora da sala.
- **15/12/2026:** ADR-016 aceita e ADR-017 escrita. Todas as decisões foram [reavaliadas](adr/README.md#reavaliação-das-decisões-trabalho-final).

## Pontos acordados

Todos **resolvidos em 16/11/2026**, com a ADR da última coluna.

| Na arquitetura do T2 | Na implementação do T3 | ADR do T2 afetada | ADR do T3 |
|---|---|---|---|
| Amazon SQS + DLQ | ElasticMQ | ADR-002, ADR-005 | [ADR-006](adr/ADR-006-infraestrutura-local.md) |
| ECS Fargate + ALB | Docker Compose + Nginx | ADR-005 | [ADR-006](adr/ADR-006-infraestrutura-local.md) |
| S3 Object Lock | RustFS com Object Lock (acordado como MinIO; ver abaixo) | ADR-003 | [ADR-006](adr/ADR-006-infraestrutura-local.md) |
| Amazon SES | Mailpit | — | [ADR-006](adr/ADR-006-infraestrutura-local.md) |
| Amazon Cognito | JWT próprio | ADR-001 | [ADR-007](adr/ADR-007-autenticacao-propria.md) |
| AWS KMS | Chave em variável de ambiente | ADR-001 | [ADR-007](adr/ADR-007-autenticacao-propria.md) |
| ACT ICP-Brasil (RFC 3161) | FreeTSA (RFC 3161) | ADR-003 | [ADR-008](adr/ADR-008-carimbo-freetsa.md) |
| Contêiner efêmero por captura | Navegador novo por sessão no worker | ADR-001 | [ADR-009](adr/ADR-009-isolamento-da-captura.md) |
| (não definido no T2) | HTTP entre serviços para a reserva; fila para a captura | — | [ADR-010](adr/ADR-010-comunicacao-entre-servicos.md) |

## Decisões do Trabalho Final

| Na arquitetura do T2 ou do T3 | Na entrega final | ADR | Situação |
|---|---|---|---|
| Fila só para a captura (ADR-010) | Segunda fila, `notificacoes`, para os e-mails | [ADR-016](adr/ADR-016-notificacoes-por-fila.md) | **Resolvido em 15/12/2026.** Falta levar ao Grupo 4 |
| Gravação "automatizada ou assistida" (componente 10) | Só automatizada, conduzida pelo worker | [ADR-017](adr/ADR-017-gravacao-de-video-automatica.md) | **Resolvido em 15/12/2026.** Falta levar ao Grupo 4 |

## Anotados durante a implementação

Ao encontrar algo que precise mudar na arquitetura, anote aqui (data, quem, o quê) e combine com o Grupo 4 antes de escrever a ADR.

| Data | Quem | Ponto | Situação |
|---|---|---|---|
| 10/11/2026 | Cauã | A MinIO tirou as imagens públicas do Docker Hub e do quay.io em 2026. O armazenamento local passou a ser o RustFS, com a mesma API do S3 e Object Lock. O Grupo 4 foi avisado na Issue #1 | **Resolvido em 16/11/2026** (ADR-006) |
| 15/12/2026 | João | O relatório (REQ14) mostra o modo da captura, mas o contrato da conclusão não trazia o modo. Ele era deduzido dos arquivos | **Resolvido em 15/12/2026.** O captura-worker envia `modo`, e a relatorios-api o guarda em `registros.modo`. A dedução só vale para conclusões sem `modo`. Registros anteriores à migração ficam como `TELA`, mesmo os de vídeo |
| 15/12/2026 | Cauã | A registro-api e o captura-worker criavam o mesmo esquema ao subir juntos, e um dos dois podia falhar | **Resolvido em 15/12/2026**, com uma trava no banco (`RegistroDatabaseService`) |
