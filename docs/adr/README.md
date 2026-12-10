# ADRs do Trabalho III

As ADR-001 a ADR-005 são do Grupo 4 e estão no [documento arquitetural do T2](../arquitetura/Documento_Arquitetural_T2_Grupo4.pdf) (resumidas em [`ADR's.md`](../../ADR's.md), na raiz). Elas continuam valendo. As ADRs desta pasta registram os desvios que a implementação do T3 precisou fazer.

## Situação

- **10/11/2026, em sala:** os desvios foram acordados com a equipe autora da arquitetura (Daniel Santana, Davi Guimarães, Gabriel Barreto e Leone Vicentine). Registro do acordo: Issue #1.
- **16/11/2026:** ADRs escritas e commitadas. A sessão supervisionada de 12/11 não aconteceu, e o professor autorizou registrar as ADRs fora da sala.
- **01/12/2026, em sala:** ADRs 011 a 015 propostas a partir da nova demanda do cliente; redigidas com apoio de IA (Claude) e revisadas pela equipe.
- **Uso de IA:** as ADRs foram redigidas com apoio de IA (Claude) a partir do que a equipe decidiu e implementou. A equipe revisou o texto e assume as decisões.

## Índice

| ADR | Título | Status | ADR do T2 afetada |
|---|---|---|---|
| [ADR-006](ADR-006-infraestrutura-local.md) | Infraestrutura local equivalente aos serviços da AWS | Aceita | ADR-002, ADR-003, ADR-005 |
| [ADR-007](ADR-007-autenticacao-propria.md) | Autenticação com JWT próprio e chaves em variáveis de ambiente | Aceita | ADR-001 |
| [ADR-008](ADR-008-carimbo-freetsa.md) | FreeTSA como autoridade de carimbo do tempo | Substituída pela ADR-015 | ADR-003 |
| [ADR-009](ADR-009-isolamento-da-captura.md) | Contexto de navegador novo por captura | Aceita | ADR-001 |
| [ADR-010](ADR-010-comunicacao-entre-servicos.md) | HTTP interno entre serviços e fila só para a captura | Aceita | complementa a ADR-005 |
| [ADR-011](ADR-011-organizacoes-membros-papeis.md) | Organizações, membros e papéis | Proposta | complementa a ADR-007 (e a ADR-001) |
| [ADR-012](ADR-012-creditos-e-evidencias-da-organizacao.md) | Créditos e evidências da organização | Proposta | emenda a ADR-004 e a ADR-010 |
| [ADR-013](ADR-013-isolamento-de-inquilinos-pool-e-silo.md) | Isolamento de inquilinos híbrido: pool e silo | Proposta | emenda a ADR-005 e a ADR-010 |
| [ADR-014](ADR-014-instalacao-na-infraestrutura-do-cliente.md) | Instalação na infraestrutura do cliente com uma única base de código | Proposta | emenda a ADR-006 (e a ADR-005) |
| [ADR-015](ADR-015-carimbo-act-icp-brasil.md) | Carimbo do tempo por ACT credenciada na ICP-Brasil, sem relógio local em produção | Proposta | substitui a ADR-008; volta à ADR-003 |
| [ADR-016](ADR-016-notificacoes-por-fila.md) | Notificações por e-mail assíncronas, por fila | Proposta | emenda a ADR-010; aplica a ADR-006 ao componente 08 |

Os desvios trocam serviços gerenciados da AWS por equivalentes locais e definem o que o T2 não definiu. Não mudam o estilo baseado em serviços, os seis serviços nem as Top 4 características.

As ADR-011 a ADR-015 respondem à nova demanda do cliente apresentada em sala em 01/12/2026 (organizações, créditos compartilhados, isolamento de dados e instalação na infraestrutura do cliente). Também não mudam o estilo nem os seis serviços.

## Modelo

Cada ADR tem: status, data, contexto, decisão, alternativas consideradas, justificativa, consequências, requisitos e restrições relacionados, ADR do T2 afetada e registro do acordo com o Grupo 4. Nas ADR-011 a ADR-015, o registro do acordo dá lugar à seção "Escopo no T3", que separa o que implementar agora do que não dá tempo.

Para mudar uma decisão, crie uma ADR nova que substitua a anterior e altere o status da antiga para "Substituída pela ADR-0XX". Não reescreva o histórico.
