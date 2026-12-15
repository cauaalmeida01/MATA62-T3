# ADR-017 — Gravação de vídeo automática conduzida pelo worker

- **Status:** Aceita
- **Data:** 15/12/2026
- **ADRs afetadas:** aplica a ADR-002 do T2 (captura pela fila) ao modo vídeo; complementa a ADR-009 (um contexto de navegador novo por captura)

## Contexto

O REQ09 pede um registro em vídeo. O componente 10 (Captura) do Grupo 4 prevê navegação "automatizada ou assistida". O protótipo de telas desenha a forma assistida: uma sessão em que o próprio usuário navega enquanto o sistema grava.

A captura de tela já roda no captura-worker, pela fila e sem ninguém olhando. A sessão assistida não cabe nesse desenho. Ela exige transmitir a tela do navegador do servidor para o usuário, receber os cliques dele e manter uma conexão aberta durante toda a gravação. Como o worker processa uma mensagem por vez, uma sessão aberta também seguraria a fila.

## Decisão

- **O worker conduz a gravação sozinho.** Ele abre a URL, espera a rede ficar parada e rola a página aos poucos até o fim. O usuário escolhe "Vídeo" ao pedir o registro e acompanha o status, como na captura de tela.
- **Um motor novo atrás da mesma porta.** O `PlaywrightVideoMotorCaptura` implementa `IMotorCaptura` e devolve o mesmo `ResultadoCaptura` do motor de tela, com `captura.webm` e `rede.har`.
- **O motor é escolhido pelo modo.** O `WorkerModule` monta o mapa `MOTORES_CAPTURA` (`TELA` e `VIDEO`), e o `ProcessarCapturaUseCase` busca nele o motor do `modo` da mensagem. Modo sem motor é erro.
- **A segurança é a da ADR-009.** Cada gravação tem um contexto de navegador novo, e cada sub-requisição passa pelo bloqueio de SSRF.
- **Vídeo de até `DURACAO_MAXIMA_VIDEO_S`** (padrão de 30 segundos). Se a página acaba antes, a gravação acaba antes.
- **Limite de 50 MB por arquivo** na evidencia-api, ajustável por `EVIDENCIA_MAX_UPLOAD_MB`. Antes eram 25 MB.
- **O `ffmpeg` do Playwright entra só na imagem do captura-worker** (`Dockerfile`), porque o `recordVideo` depende dele.
- **O resto do fluxo é o mesmo:** fila, selagem, conclusão, crédito e e-mail. O `modo` segue no contrato da conclusão e fica gravado em `relatorios.registros`.

## Alternativas consideradas

1. **Sessão assistida, com o usuário navegando.** Registra melhor o caminho que o usuário fez, inclusive em páginas que pedem clique. Descartada nesta entrega: exige transmissão de tela, um canal de entrada e um controle de sessão que o sistema não tem. É a evolução natural do REQ09.
2. **Gravar no navegador do usuário** (extensão ou `getDisplayMedia`). Descartada: o arquivo nasceria na máquina de uma das partes, que poderia alterá-lo antes da selagem.
3. **Um serviço ou uma fila só para vídeo.** Isolaria a carga do vídeo. Descartada: mais um contêiner e mais um contrato para um fluxo igual ao da tela. O worker já escala com `--scale captura-worker=N`.
4. **Montar o vídeo a partir de vários screenshots com ffmpeg.** Descartada: o Playwright já grava a sessão, e uma montagem seria mais fácil de contestar como prova.

## Justificativa

A porta `IMotorCaptura` já separava o que capturar de como capturar. Com ela, o vídeo entrou como mais um motor, sem criar outro fluxo de selagem, crédito ou conclusão.

O `ProcessarCapturaUseCase` precisou mudar uma vez: recebia um motor só e passou a receber o mapa. Daqui em diante, um modo novo não muda a escolha do motor nesse caso de uso. Ele entra no mapa e nas listas de modos aceitos (`MODOS_CAPTURA`) da registro-api, do captura-worker e da relatorios-api.

A gravação automática também é repetível: a fila pode tentar de novo depois de uma falha sem chamar o usuário.

## Consequências

**Positivas**
- REQ09 atendido com a mesma fila, a mesma selagem e o mesmo controle de créditos do REQ11.
- O vídeo tem SHA-256, entra no manifesto carimbado e sai no pacote ZIP.
- A evidência nasce no servidor, fora do alcance do usuário.

**Negativas**
- **O usuário não conduz a gravação.** Conteúdo que depende de login, clique ou rolagem dentro de um elemento da página não aparece no vídeo.
- **Até dois Chromium por worker.** Cada motor Playwright abre o seu navegador no primeiro uso e o mantém aberto. Um worker que já fez os dois modos gasta mais memória.
- **O vídeo pode passar um pouco do limite.** A gravação começa antes de a página carregar, e o prazo só é conferido na rolagem. Uma página lenta soma o tempo de carga, que vai até `CAPTURA_TIMEOUT_MS` (30 segundos).
- **Sem áudio:** o `recordVideo` do Playwright grava só a imagem.
- **Arquivo acima do limite falha sempre.** A evidencia-api recusa, a mensagem vai para a DLQ depois de 3 tentativas e o crédito volta.
- O arquivo inteiro passa pela memória do worker e da evidencia-api. No detalhe, o navegador também baixa o vídeo inteiro antes de tocar.
- A imagem do captura-worker fica maior com o `ffmpeg`.

**O que o teste ponta a ponta mostrou.** O motor de vídeo envia o HAR como `application/har+json`, e a evidencia-api só aceitava `application/json` e `application/octet-stream`. Com isso, nenhuma gravação concluía, embora os testes unitários passassem. A evidencia-api passou a aceitar os três tipos, e o passo **g** do `npm run e2e` cobre esse caminho.

## Requisitos e restrições relacionados

- REQ09 (concluir gravação), REQ08 (escolha do modo no pedido), REQ10 (e-mail da gravação) e REQ13 (o vídeo toca no detalhe).
- Top 4: Disponibilidade (a gravação roda na fila) e Segurança (contexto novo e bloqueio de SSRF).
- Componente 10 Captura do documento do T2.

## Acordo com o Grupo 4

O componente 10 já admite navegação "automatizada ou assistida", então a escolha cabe no que o T2 definiu. Ela ainda não foi levada ao Grupo 4.
