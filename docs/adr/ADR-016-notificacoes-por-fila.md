# ADR-016 — Notificações por e-mail assíncronas, por fila

- **Status:** Aceita
- **Data:** 10/12/2026 (revista contra o código final em 15/12/2026)
- **ADRs afetadas:** emenda o item 4 da ADR-010 ("a fila continua só para a captura"); aplica a ADR-006 (Mailpit no lugar do Amazon SES) ao serviço Notificações (componente 08 do T2)

## Contexto

O Grupo 4 previu o serviço Notificações (componente 08), que manda e-mails pelo Amazon SES. Três fluxos precisam dele:

- **REQ11b e REQ10:** avisar o usuário que a captura de tela ou a gravação em vídeo terminou e a evidência foi selada;
- o aviso de falha, quando a captura cai na DLQ e o crédito é devolvido;
- **REQ02:** mandar o link de recuperação de senha.

Quem sabe que o fato aconteceu está em outro serviço: a relatorios-api conclui o registro, o captura-worker processa a DLQ e a contas-api cuida da senha. O e-mail não pode atrasar nem desfazer essas operações. Um SMTP fora do ar não pode impedir a conclusão de um registro já selado e com crédito efetivado.

A ADR-010 decidiu que a fila serve só para a captura e que as outras chamadas entre serviços são HTTP. A ADR-006 trocou o SES pelo Mailpit, que já estava no compose sem ninguém usar.

## Decisão

- **Uma fila nova, `notificacoes`, com DLQ `notificacoes-dlq`** depois de 3 recebimentos (`infra/elasticmq/elasticmq.conf`), no mesmo formato da fila `captura`.
- **Quem publica não conhece SQS nem SMTP.** A porta `IPublicadorNotificacao` fica em `libs/compartilhado/src/notificacoes` (como a `ITokensRevogados`) e o adaptador `SqsPublicadorNotificacao` em `libs/infra/src/notificacoes`. O evento é `{ eventoId, tipo, usuarioId?, email?, dados }` (`docs/contratos.md`, seção 4.2).
- **Um serviço novo, o `notificacoes-worker`**, no molde do captura-worker: consome a fila, resolve o destinatário e envia. Se o evento traz `email`, usa esse; senão busca nome e e-mail na contas-api por uma rota interna (`GET /api/internal/usuarios/:id/contato`), como manda a ADR-010.
- **Um modelo de e-mail por tipo**, num mapa `tipo → modelo` (`criarCatalogoModelos`). São três: `REGISTRO_CONCLUIDO`, `REGISTRO_FALHOU` e `RECUPERACAO_SENHA`. Tipo novo é um modelo novo no mapa e um nome novo em `TIPOS_NOTIFICACAO`; o caso de uso e o consumidor não mudam.
- **Tela e vídeo usam o mesmo tipo.** O evento `REGISTRO_CONCLUIDO` leva o `modo`, e o modelo troca o assunto e a frase. Um evento sem `modo` usa a frase da tela.
- **Mailpit no lugar do SES** (ADR-006). O envio fica atrás da porta `IEnviadorEmail`, com o adaptador `SmtpEnviadorEmail` (nodemailer). Os e-mails aparecem em `http://localhost:8025`.
- **Idempotência por `eventoId`.** O worker grava cada evento enviado em `notificacoes.enviadas` e confirma sem reenviar um `eventoId` repetido. Quem pode publicar o mesmo fato duas vezes usa um `eventoId` determinístico: a relatorios-api deriva do `registroId`, e o captura-worker, do `solicitacaoId`. Cada pedido de recuperação de senha é um fato novo, então a contas-api usa um `eventoId` aleatório.
- **A falha do e-mail nunca desfaz a operação.** Se a publicação falha, a conclusão (ou a liberação do crédito na DLQ) continua valendo e o erro vai para o log. Na recuperação de senha, a resposta continua 202, porque um erro revelaria que a conta existe. Se o envio falha no worker, a mensagem volta para a fila e, depois de 3 tentativas, vai para a `notificacoes-dlq`.

## Alternativas consideradas

1. **Chamar o SMTP direto de cada serviço.** Descartada: cada serviço precisaria de credenciais de SMTP e de modelos de e-mail, e um SMTP lento deixaria a conclusão do registro lenta.
2. **Rota HTTP interna no serviço Notificações** (seguindo a ADR-010 à risca). Descartada: se o serviço Notificações estiver fora do ar, o aviso se perde ou quem chama tem de guardar e repetir. A fila já faz isso, com DLQ.
3. **Outbox** (gravar o evento na mesma transação do registro e publicar depois). Garante que nenhum aviso se perde, mas exige uma tabela e um publicador por serviço. Fica como evolução (ver consequências).
4. **Amazon SES de verdade.** Descartado pelos mesmos motivos da ADR-006: conta na AWS, credenciais compartilhadas e domínio verificado.

## Justificativa

O e-mail é um efeito colateral do registro, não parte dele. A fila deixa o aviso assíncrono e com retentativa, sem acoplar a conclusão ao SMTP: o mesmo motivo que levou a captura para a fila na ADR-002. Concentrar modelos e SMTP num serviço só segue o componente 08 do Grupo 4, e o publicador na biblioteca evita que cada serviço reescreva o acesso ao SQS. A idempotência por `eventoId` é necessária porque a fila entrega pelo menos uma vez e as conclusões podem ser repetidas (ADR-010, item 3).

## Consequências

**Positivas**
- REQ11b atendido sem que a conclusão dependa do SMTP. Ela só espera a publicação na fila, com tempo limite curto.
- O REQ02 entrou sem mudar nenhuma linha do notificacoes-worker: o modelo já existia, e a contas-api só publica o evento.
- O REQ10 mudou só o modelo `RegistroConcluidoModelo` e os dados do evento. O caso de uso, o consumidor e a fila ficaram iguais.
- Reprocessar a mesma mensagem não gera um segundo e-mail.
- Trocar o Mailpit pelo SES é escrever um adaptador de `IEnviadorEmail`.

**Negativas**
- **Pelo menos uma vez, não exatamente uma vez.** Se o worker cair entre enviar e gravar o `eventoId`, a retentativa manda o e-mail de novo. Dois workers com o mesmo evento ao mesmo tempo também podem enviar duas vezes.
- **Um aviso pode se perder.** Se a fila estiver fora do ar na hora da conclusão, o evento não é publicado e só fica o log. Uma conclusão repetida republica com o mesmo `eventoId`, mas nada força essa repetição. O outbox (alternativa 3) resolve isso.
- A `notificacoes-dlq` não tem consumidor: quem quiser saber dos e-mails que falharam precisa olhar a fila.
- Mais um contêiner e mais um esquema (`notificacoes`).
- A porta `IPublicadorNotificacao` fica em `libs/compartilhado`, e não no domínio de cada serviço, como as outras portas. Foi para que todos usassem o mesmo contrato desde o primeiro dia, no mesmo padrão da `ITokensRevogados`.

## Requisitos e restrições relacionados

- REQ11b (confirmação da captura por e-mail), REQ10 (e-mail da gravação em vídeo) e REQ02 (recuperação de senha).
- Top 4: Disponibilidade (o e-mail não bloqueia o registro) e Confiabilidade (retentativa e DLQ).
- Componente 08 Notificação por E-mail do documento do T2.

## Acordo com o Grupo 4

O Mailpit no lugar do SES foi acordado em sala em 10/11/2026 (Issue #1, ADR-006). A segunda fila, que emenda a ADR-010, ainda não foi levada ao Grupo 4: está pendente.
