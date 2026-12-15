# ADRs do Trabalho III e do Trabalho Final

As ADR-001 a ADR-005 são do Grupo 4 e estão no [documento arquitetural do T2](../arquitetura/Documento_Arquitetural_T2_Grupo4.pdf) (resumidas em [`ADR's.md`](../../ADR's.md), na raiz). Elas continuam valendo. As ADRs desta pasta registram os desvios e as decisões que a implementação precisou tomar. A [reavaliação](#reavaliação-das-decisões-trabalho-final) diz como cada uma ficou na entrega final.

## Situação

- **10/11/2026, em sala:** os desvios foram acordados com a equipe autora da arquitetura (Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone Vicentine). Registro do acordo: Issue #1.
- **16/11/2026:** ADRs escritas e commitadas. A sessão supervisionada de 12/11 não aconteceu, e o professor autorizou registrar as ADRs fora da sala.
- **01/12/2026, em sala:** ADRs 011 a 015 propostas a partir da nova demanda do cliente; redigidas com apoio de IA (Claude) e revisadas pela equipe.
- **15/12/2026:** ADR-016 revista contra o código final e aceita; ADR-017 escrita. As duas foram redigidas com apoio de IA (Claude) e revisadas pela equipe. [confirmar: autorização do professor para registrar fora da sala]
- **Uso de IA:** as ADRs foram redigidas com apoio de IA (Claude) a partir do que a equipe decidiu e implementou. A equipe revisou o texto e assume as decisões.

## Índice

| ADR | Título | Status | ADR do T2 afetada |
|---|---|---|---|
| [ADR-006](ADR-006-infraestrutura-local.md) | Infraestrutura local equivalente aos serviços da AWS | Aceita | ADR-002, ADR-003, ADR-005 |
| [ADR-007](ADR-007-autenticacao-propria.md) | Autenticação com JWT próprio e chaves em variáveis de ambiente | Aceita | ADR-001 |
| [ADR-008](ADR-008-carimbo-freetsa.md) | FreeTSA como autoridade de carimbo do tempo | Substituída pela ADR-015 | ADR-003 |
| [ADR-009](ADR-009-isolamento-da-captura.md) | Contexto de navegador novo por captura | Aceita; complementada pela ADR-017 | ADR-001 |
| [ADR-010](ADR-010-comunicacao-entre-servicos.md) | HTTP interno entre serviços e fila só para a captura | Aceita; emendada pela ADR-016 | complementa a ADR-005 |
| [ADR-011](ADR-011-organizacoes-membros-papeis.md) | Organizações, membros e papéis | Proposta | complementa a ADR-007 (e a ADR-001) |
| [ADR-012](ADR-012-creditos-e-evidencias-da-organizacao.md) | Créditos e evidências da organização | Proposta | emenda a ADR-004 e a ADR-010 |
| [ADR-013](ADR-013-isolamento-de-inquilinos-pool-e-silo.md) | Isolamento de inquilinos híbrido: pool e silo | Proposta | emenda a ADR-005 e a ADR-010 |
| [ADR-014](ADR-014-instalacao-na-infraestrutura-do-cliente.md) | Instalação na infraestrutura do cliente com uma única base de código | Proposta | emenda a ADR-006 (e a ADR-005) |
| [ADR-015](ADR-015-carimbo-act-icp-brasil.md) | Carimbo do tempo por ACT credenciada na ICP-Brasil, sem relógio local em produção | Proposta | substitui a ADR-008; volta à ADR-003 |
| [ADR-016](ADR-016-notificacoes-por-fila.md) | Notificações por e-mail assíncronas, por fila | Aceita | emenda a ADR-010; aplica a ADR-006 ao componente 08 |
| [ADR-017](ADR-017-gravacao-de-video-automatica.md) | Gravação de vídeo automática conduzida pelo worker | Aceita | aplica a ADR-002 ao modo vídeo; complementa a ADR-009 |

Os desvios trocam serviços gerenciados da AWS por equivalentes locais e definem o que o T2 não definiu. Não mudam o estilo baseado em serviços, os seis serviços nem as Top 4 características.

As ADR-011 a ADR-015 respondem à nova demanda do cliente apresentada em sala em 01/12/2026 (organizações, créditos compartilhados, isolamento de dados e instalação na infraestrutura do cliente). Também não mudam o estilo nem os seis serviços.

## Reavaliação das decisões (Trabalho Final)

Em 15/12/2026 cada decisão foi comparada com o código da entrega final. As ADR-001 a ADR-005 seguem a numeração do PDF do T2.

| ADR | Situação | Por quê |
|---|---|---|
| ADR-001 Segurança e controle de acesso | Continua valendo; emendada pela ADR-007 e pela ADR-009 | Login obrigatório, sessão que expira e checagem de dono em cada serviço estão no código. As rotas novas (PDF, ZIP e arquivos do registro) usam a mesma regra: registro de outro usuário responde 404 |
| ADR-002 Captura pela fila | Continua valendo; emendada pela ADR-006 | A gravação em vídeo entrou na mesma fila, com as mesmas 3 tentativas e a DLQ |
| ADR-003 Integridade das evidências | Continua valendo; emendada pela ADR-006 e pela ADR-008 | Hash, manifesto, carimbo e armazenamento com Object Lock valem também para o vídeo. O ZIP permite conferir a prova fora do sistema |
| ADR-004 Débito de créditos | Continua valendo, sem emenda | Reservar, efetivar ou liberar não mudou com o vídeo: 1 crédito por registro nos dois modos |
| ADR-005 Estilo baseado em serviços | Continua valendo; complementada pela ADR-006 e pela ADR-010 | O serviço Notificações foi implementado. Os seis serviços do Grupo 4 existem no código (em Créditos e Pagamentos, sem a parte de pagamento) |
| ADR-006 Infraestrutura local | Continua valendo | O sistema sobe com `docker compose up --build`. O Mailpit, antes parado no compose, agora recebe os e-mails |
| ADR-007 JWT próprio | Continua valendo | O token é o mesmo. A recuperação de senha (REQ02), que a ADR listava como ausente, foi implementada. Trocar a senha ainda não encerra as sessões abertas |
| ADR-008 FreeTSA | Em vigor no código | A FreeTSA continua sendo a autoridade usada, com o relógio local como contingência. O status "Substituída pela ADR-015" só tem efeito quando a ADR-015 for aceita |
| ADR-009 Contexto novo por captura | Continua valendo; complementada pela ADR-017 | Vale para os dois modos. Cada worker pode ter dois Chromium abertos, e não mais um |
| ADR-010 HTTP interno e fila só para a captura | Emendada pela ADR-016 | O item 4 mudou: há uma segunda fila, a de notificações. O resto vale, com duas chamadas internas novas: relatorios-api → evidencia-api (arquivos) e notificacoes-worker → contas-api (contato) |
| ADR-011 Organizações, membros e papéis | Proposta, fora do escopo | Não implementada. O sistema atende usuários individuais |
| ADR-012 Créditos e evidências da organização | Proposta, fora do escopo | Não implementada. Depende da ADR-011 |
| ADR-013 Isolamento de inquilinos | Proposta, fora do escopo | Não implementada. Sem organizações, não há inquilinos para separar |
| ADR-014 Instalação na infraestrutura do cliente | Proposta, fora do escopo | Não implementada. Não há imagens versionadas nem processo de atualização |
| ADR-015 ACT ICP-Brasil | Proposta, fora do escopo | Não implementada. Exige contrato pago com uma autoridade credenciada |
| ADR-016 Notificações por fila | Aceita | Implementada. Atende REQ02, REQ10 e REQ11b |
| ADR-017 Gravação de vídeo automática | Aceita | Implementada. Atende o REQ09 |

**Por que as ADR-011 a ADR-015 ficam como propostas.** Elas respondem à demanda fictícia do cliente apresentada em sala em 01/12/2026. Implementá-las mudaria o dono dos créditos e dos registros em vários serviços e não atenderia nenhum dos 16 requisitos desta entrega. Por isso os requisitos que faltavam tiveram prioridade. Nada delas está no código, nem os itens que cada uma marcou como "Implementar agora" na seção "Escopo no T3".

## Modelo

Cada ADR tem: status, data, contexto, decisão, alternativas consideradas, justificativa, consequências, requisitos e restrições relacionados, ADR do T2 afetada e registro do acordo com o Grupo 4. Nas ADR-011 a ADR-015, o registro do acordo dá lugar à seção "Escopo no T3", que separa o que implementar agora do que não dá tempo.

Para mudar uma decisão, crie uma ADR nova que substitua a anterior e altere o status da antiga para "Substituída pela ADR-0XX". Não reescreva o histórico.
