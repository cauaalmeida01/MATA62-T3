# ADR-015 — Carimbo do tempo por ACT credenciada na ICP-Brasil, sem relógio local em produção

- **Status:** Proposta
- **Data:** 01/12/2026
- **ADRs afetadas:** substitui a ADR-008 (FreeTSA); volta à decisão original da ADR-003 do T2

## Contexto

A ADR-008 trocou a ACT ICP-Brasil da ADR-003 pela FreeTSA e criou um fallback: se a FreeTSA não responde, o `Rfc3161Carimbador` carimba com o relógio do servidor e marca a fonte como `RELOGIO_LOCAL`. A própria ADR-008 registrou que esse carimbo não prova data a terceiros.

A demanda do cliente muda o peso disso. Algumas instituições vão rodar o Veridit na própria infraestrutura (ADR-014), e as evidências geradas lá devem ter a mesma validade jurídica das geradas no ambiente do Veridit. Nessas instalações, a TI da instituição controla o relógio do servidor, o banco e o armazenamento. Um carimbo com o relógio local, ou qualquer prova que dependa só do servidor, vale o que vale a palavra de quem o opera. Para uma das partes de um processo, isso não basta.

## Decisão

- **A prova vem de um terceiro confiável, não do servidor.** Cada evidência tem o SHA-256 do manifesto (como hoje, ADR-008) carimbado por uma **Autoridade de Carimbo do Tempo credenciada na ICP-Brasil**, pelo protocolo RFC 3161. É a decisão original da ADR-003.
- **O fallback `RELOGIO_LOCAL` fica proibido em produção e nas instalações de clientes.** Uma variável controla isso (proposta: `CARIMBO_PERMITIR_RELOGIO_LOCAL`). Com `false`, se a ACT não responder, o carimbador lança erro em vez de usar o relógio local. O fallback só existe para desenvolvimento.
- **Sem carimbo, a evidência fica pendente e é retentada.** Os arquivos e o manifesto são gravados no armazenamento imutável como hoje, mas a evidência fica com o carimbo pendente (proposto: estado `AGUARDANDO_CARIMBO`). Um job tenta carimbar de novo até conseguir. O registro só é concluído, e o crédito só é efetivado, quando o carimbo chega. A evidência nunca é selada com o relógio local.
- **A verificação é igual em qualquer instalação.** Verificar uma evidência é recalcular o SHA-256 dos arquivos e do manifesto e validar o token RFC 3161 até a raiz da ICP-Brasil. Nada disso consulta o banco nem o relógio de quem gerou a evidência; dá para verificar fora do Veridit, com ferramentas padrão (`openssl ts -verify`).
- **A fonte gravada identifica a ACT.** Hoje o adaptador grava `fonte: "FREETSA"` fixo, qualquer que seja a `TSA_URL`. A fonte passa a vir da configuração junto com a URL (proposto: `TSA_NOME`).

## Alternativas consideradas

1. **Manter a FreeTSA com o fallback (ADR-008).** Descartada para produção: o carimbo da FreeTSA não tem presunção de validade jurídica, e o `RELOGIO_LOCAL` não prova nada quando o servidor é da outra parte.
2. **Falhar a captura quando a ACT não responde.** Descartada pelo mesmo motivo da ADR-008: o conteúdo pode sumir da internet. Com o estado pendente, a captura é guardada e o carimbo chega depois.
3. **Assinar a evidência com um certificado ICP-Brasil da instituição.** Descartada como prova de data: a assinatura prova quem assinou, não quando. Pode complementar o carimbo, mas não substitui.
4. **Blockchain.** Já descartada na ADR-003 do T2.

## Justificativa

A validade jurídica precisa ser a mesma em qualquer instalação, e quem opera a instalação pode ser parte interessada. A única forma de não depender do operador é a prova vir de fora: um carimbo de ACT credenciada, verificável por qualquer pessoa. O mecanismo da ADR-008 (manifesto, SHA-256, RFC 3161, porta `ICarimbadorTempo`) continua; muda a autoridade, e some o atalho que deixava a prova depender do servidor.

## Consequências

**Positivas**
- Evidência com presunção de validade jurídica, igual na nuvem do Veridit e na instituição.
- Verificação independente de quem operou o sistema.
- Nenhuma evidência "meio provada": ou tem carimbo de ACT, ou está pendente e todos sabem.

**Negativas**
- Custo por carimbo e contrato com uma ACT. Na instituição, o contrato pode ser do Veridit ou da própria instituição.
- Dependência de rede de saída para a ACT. Uma instalação sem essa saída não consegue concluir registros.
- Enquanto a ACT está fora, o registro fica pendente e o usuário espera. O carimbo marca a hora em que foi emitido, não a hora da captura: quanto maior a espera, maior a distância entre as duas, e o relatório deve mostrar ambas.
- Mais um estado para controlar (`AGUARDANDO_CARIMBO`) e uma reserva de crédito que fica aberta mais tempo. A reconciliação que libera reservas presas há mais de 15 minutos (`docs/contratos.md`, seção 4) não pode liberar essas.
- As evidências antigas com `RELOGIO_LOCAL` ou `FREETSA` continuam como estão, com a fonte gravada.

## Requisitos e restrições relacionados

- Demanda do cliente de 01/12/2026, item 4 (mesma validade jurídica em qualquer instalação).
- Top 4: Auditabilidade.
- REQ11 (selagem na conclusão) e REQ13 (o detalhe mostra o carimbo e a fonte).

## Escopo no T3

**Implementar agora**
- Variável `CARIMBO_PERMITIR_RELOGIO_LOCAL` no `Rfc3161Carimbador`: com `false`, lança erro em vez de usar o relógio local. O `.env.example` fica com `true`, para a demonstração não parar quando a FreeTSA cair.

**Não dá tempo**
- Contrato com uma ACT credenciada na ICP-Brasil: tem custo e prazo comercial, fora do alcance da disciplina. A FreeTSA continua no ambiente de demonstração.
- Estado `AGUARDANDO_CARIMBO` e o job de nova tentativa: muda a evidencia-api, o captura-worker, a reconciliação de créditos e o contrato da conclusão. Até lá, com a variável em `false`, a falha do carimbo cai no fluxo atual da fila: a mensagem é retentada e, depois de 3 tentativas, vai para a DLQ, que libera o crédito e marca a solicitação como `FALHOU`.
- Validação completa do token até a raiz da ICP-Brasil: hoje o serviço só confere que o carimbo corresponde ao hash do manifesto, sem validar a assinatura nem a cadeia (limitação já registrada na ADR-008).
- Fonte configurável (`TSA_NOME`): só faz sentido quando houver uma segunda autoridade.
