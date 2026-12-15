# SOLID no Veridit

Onde cada princípio foi usado e por quê. Cada um tem **um exemplo principal**, o melhor para mostrar em sala, e uma lista com os outros.

Os serviços seguem a mesma divisão, chamada de Portas e Adaptadores:

```
dominio/                     entidades, erros e portas (interfaces)    não conhece Nest, banco nem HTTP
aplicacao/                   casos de uso                              depende das portas
infra/                       adaptadores: PostgreSQL, SQS, HTTP, PDF   implementa as portas
apresentacao/ ou entrada/    controllers e DTOs                        traduz HTTP para casos de uso
app.module.ts ou             raiz de composição                        liga cada porta ao seu adaptador
worker.module.ts
```

| Princípio | Exemplo principal | Onde abrir |
|---|---|---|
| S — Responsabilidade única | Recuperação de senha | `apps/contas-api/src/aplicacao/` |
| O — Aberto/fechado | Mapa tipo → modelo de e-mail | `apps/notificacoes-worker/src/aplicacao/modelos-email/index.ts` |
| L — Substituição de Liskov | Motores de captura | `apps/captura-worker/src/infra/` |
| I — Segregação de interfaces | Um `ICreditosClient` por consumidor | `apps/*/src/dominio/portas/creditos-client.port.ts` |
| D — Inversão de dependência | Relatório em PDF | `apps/relatorios-api/src/aplicacao/gerar-relatorio.ts` |

---

## S — Responsabilidade única

**Cada classe tem um só motivo para mudar.**

### Exemplo principal: recuperação de senha (REQ02, contas-api)

| Classe | Arquivo | Muda quando |
|---|---|---|
| `SolicitarRecuperacaoSenhaUseCase` | `aplicacao/solicitar-recuperacao-senha.use-case.ts` | muda o pedido do link |
| `RedefinirSenhaUseCase` | `aplicacao/redefinir-senha.use-case.ts` | muda a troca da senha |
| `TokenRecuperacao` | `dominio/token-recuperacao.ts` | muda o formato, o hash ou a validade do token |
| `PostgresTokensRecuperacaoRepository` | `infra/postgres-tokens-recuperacao.repository.ts` | muda onde o token é guardado |

**Por quê:** pedir o link e trocar a senha acontecem em momentos diferentes e têm riscos diferentes. O pedido não pode revelar se a conta existe. A troca não pode aceitar o mesmo link duas vezes. Em classes separadas, cada regra é lida e testada sozinha.

### Outros exemplos

- **Notificações:** `EnviarNotificacaoUseCase` coordena, cada `ModeloEmail` escreve o texto, `SmtpEnviadorEmail` envia e `PostgresNotificacoesEnviadas` guarda o que já foi enviado.
- **Aviso de conclusão:** `AvisarConclusaoRegistro` (relatorios-api) e `AvisarFalhaRegistro` (captura-worker) montam e publicam o evento. `ConcluirRegistro` e `ProcessarDlqUseCase` não conhecem o formato dele.
- **Vídeo:** `PlaywrightVideoMotorCaptura` cuida só da gravação e da rolagem, separado do motor de screenshot.
- **ZIP:** `ObterArquivoEvidenciaUseCase` (evidencia-api) acha o arquivo no armazenamento. `PacoteZipService` (relatorios-api) só monta o pacote.
- **Arquivos do registro:** `ObterArquivoRegistro` (relatorios-api) entrega um arquivo ao dono, e só se o nome estiver no registro.
- **Regra de acesso num lugar só:** a função `buscarRegistroDoUsuario` (`consultar-registros.ts`) decide que registro de outro usuário responde 404. O detalhe, o PDF, o ZIP e os arquivos passam por ela.
- **Créditos:** `Carteira` só conhece saldo e `Reserva` só conhece status. Nenhuma sabe de HTTP ou SQL.
- **Proteção de dados:** `ScryptHasherSenha` cuida da senha, `AesProtetorCpf` do CPF e `JwtEmissorToken` do token.
- **Captura:** `ProcessarCapturaUseCase`, `ProcessarDlqUseCase` e `ReconciliarSolicitacoesTravadasUseCase` são três fluxos em três classes. `DnsValidadorUrlSegura` só valida URL contra SSRF.
- **Evidência:** `SelarEvidenciaUseCase` coordena, `Rfc3161Carimbador` carimba e `S3ArmazenamentoAdapter` guarda.
- **Front:** a camada de API devolve o arquivo, e quem salva no computador é o componente `BotaoDownload`.

---

## O — Aberto/fechado

**Dá para acrescentar um caso novo sem editar o que já funciona.**

### Exemplo principal: mapa tipo → modelo de e-mail (notificacoes-worker)

```ts
// aplicacao/modelos-email/index.ts
new Map<TipoNotificacao, ModeloEmail>([
  ['REGISTRO_CONCLUIDO', new RegistroConcluidoModelo(config.webUrl)],
  ['REGISTRO_FALHOU', new RegistroFalhouModelo()],
  ['RECUPERACAO_SENHA', new RecuperacaoSenhaModelo()],
]);
```

O `EnviarNotificacaoUseCase` pega o modelo com `this.modelos.get(evento.tipo)`. Não há `if` por tipo de e-mail.

**Por quê:** idempotência, destinatário e envio são iguais para todo e-mail. Só o texto muda. Um e-mail novo é uma classe nova, uma linha neste mapa e um nome em `TIPOS_NOTIFICACAO`. O caso de uso e o consumidor da fila não são editados.

**O que aconteceu na prática:** a recuperação de senha (REQ02) entrou na contas-api sem mudar nenhuma linha do notificacoes-worker. O e-mail de vídeo (REQ10) não virou um tipo novo: mudou só a frase dentro do `RegistroConcluidoModelo`.

### Outros exemplos

- **Vídeo (REQ09):** o `ProcessarCapturaUseCase` escolhe o motor num mapa `modo → IMotorCaptura`, montado no `worker.module.ts`.
  - Para chegar aí, o caso de uso **mudou**: recebia um motor só e passou a receber o mapa. Depois ganhou uma linha, que repassa o `modo` na conclusão do registro.
  - A partir daí, um modo novo não muda a escolha do motor. É um motor novo, uma entrada no mapa e o nome do modo nas listas `MODOS_CAPTURA` da registro-api, do captura-worker e da relatorios-api.
- **Encerrar reserva (creditos-api):** `EncerrarReservaUseCase` guarda o roteiro comum (transação, travas e gravação). `EfetivarReservaUseCase` e `LiberarReservaUseCase` só dizem o que fazer.
- **Relatório (REQ14):** outra biblioteca de PDF é uma nova classe que implementa `IGeradorRelatorio` e uma linha no `app.module.ts`. O gerador informa o próprio `tipoConteudo` e a `extensao`. Para servir um segundo formato junto com o PDF, seria preciso uma rota nova, porque o caminho atual é `relatorio.pdf`.
- **Logout:** `JwtAuthGuard` (`libs/compartilhado`) depende da porta `ITokensRevogados`. Trocar o PostgreSQL por Redis é um adaptador novo.
- **Carimbo:** uma autoridade ICP-Brasil entra como outro adaptador de `ICarimbadorTempo`.

---

## L — Substituição de Liskov

**Qualquer implementação de uma porta pode entrar no lugar da outra sem quebrar quem usa.**

### Exemplo principal: motores de captura (captura-worker)

Três classes implementam `IMotorCaptura` (`dominio/portas/motor-captura.port.ts`) e devolvem o mesmo `ResultadoCaptura`:

| Motor | O que entrega |
|---|---|
| `PlaywrightMotorCaptura` | `screenshot.png` e `rede.har` |
| `PlaywrightVideoMotorCaptura` | `captura.webm` e `rede.har` |
| `HttpSimplesMotorCaptura` | `pagina.html` e `rede.har`, sem navegador (`MOTOR_CAPTURA=http`) |

O `ProcessarCapturaUseCase` trata os três do mesmo jeito: chama `capturar`, manda os arquivos para a selagem e conclui.

**Por quê:** a selagem, o crédito e a conclusão não dependem de como a página foi capturada.

**Um limite que apareceu:** assinar a mesma interface não basta. O motor de vídeo mandava o HAR como `application/har+json` e os outros como `application/json`. O TypeScript aceitou, mas a evidencia-api recusou, e nenhum vídeo concluía. O teste ponta a ponta mostrou o erro, e a evidencia-api passou a aceitar os dois tipos.

### Outros exemplos

- **Modelos de e-mail:** os três modelos se substituem pela interface `ModeloEmail`.
- **Leitura de arquivos:** `IEvidenciaArquivosClient` tem a implementação HTTP em produção e dublês nos testes do PDF e do ZIP.
- **Repositório de registros:** `RegistroRepositorioPrisma` e `RegistroRepositorioEmMemoria` cumprem a mesma regra: se duas conclusões chegam juntas, `salvar` devolve o registro que já existe.
- **Créditos em memória:** `UnidadeDeTrabalhoEmMemoria` respeita o "tudo ou nada" da versão com PostgreSQL.

---

## I — Segregação de interfaces

**Ninguém depende de um método que não usa.**

### Exemplo principal: um cliente de créditos por consumidor

A creditos-api sabe criar carteira, reservar, efetivar e liberar. Cada serviço declara só a parte que usa:

| Serviço | Porta | Métodos |
|---|---|---|
| contas-api | `ICreditosClient` | `criarCarteira` |
| registro-api | `ICreditosClient` | `reservarCredito`, `liberarReserva` |
| captura-worker | `ICreditosClient` | `liberarReserva` |
| relatorios-api | `CreditosClient` | `efetivar` |

**Por quê:** se a rota de reservar mudar, só a registro-api muda. E o worker não tem como reservar crédito por engano, porque a porta dele não oferece isso.

### Outros exemplos

- **Notificações:** as portas são pequenas. `IEnviadorEmail` tem `enviar`, `IContatoUsuarioClient` tem `buscarContato` e `IPublicadorNotificacao` tem `publicar`.
- **Relatório e privacidade (REQ14):** o gerador de PDF recebe `DadosRelatorio`, e não o `Registro` inteiro. O tipo não tem `userId`, `reservaId` nem as chaves do armazenamento, então esses dados não chegam ao PDF por engano. Há um teste para isso em `gerar-relatorio.spec.ts`.
- **ZIP, PDF e arquivos do registro:** `IEvidenciaArquivosClient` tem só `obterArquivo`.
- **Recuperação de senha:** `ITokensRecuperacaoRepository` é separado do `IUsuarioRepository`.
- **Contas:** `IHasherSenha`, `IProtetorCpf` e `IEmissorToken`, em vez de uma "interface de segurança" única.
- **Evidência:** `IEvidenciaRepository`, `IArmazenamentoEvidencia` e `ICarimbadorTempo`, uma para cada papel.

---

## D — Inversão de dependência

**A regra de negócio depende de interfaces. A tecnologia é que se adapta a elas.**

### Exemplo principal: relatório em PDF (REQ14, relatorios-api)

```ts
// aplicacao/gerar-relatorio.ts
constructor(
  @Inject(REGISTRO_REPOSITORIO) private readonly registros: RegistroRepositorio,
  @Inject(GERADOR_RELATORIO) private readonly gerador: IGeradorRelatorio,
  @Inject(EVIDENCIA_ARQUIVOS_CLIENT) private readonly arquivos: IEvidenciaArquivosClient,
) {}
```

```ts
// app.module.ts: o único lugar que conhece a biblioteca
{ provide: GERADOR_RELATORIO, useClass: PdfKitGeradorRelatorio },
```

O `GerarRelatorioRegistro` não sabe que o PDF é feito com PDFKit, nem que a miniatura vem por HTTP da evidencia-api.

**Por quê:** a regra (só o dono baixa, e o relatório sai mesmo sem miniatura) não deve mudar se a biblioteca mudar. Em `gerar-relatorio.spec.ts`, o `GeradorFalso` entra no lugar do PDFKit, e a regra é testada sem PDF nem rede.

### Outros exemplos

- **Notificações:** quem publica conhece só `IPublicadorNotificacao`. O `SqsPublicadorNotificacao` é ligado no módulo de cada serviço. Trocar o Mailpit por outro SMTP é configuração, e por uma API de e-mail é um novo `IEnviadorEmail`.
- **Recuperação de senha:** os dois casos de uso dependem de portas. Os testes rodam sem banco nem fila.
- **ZIP e player:** `PacoteZipService` e `ObterArquivoRegistro` usam a porta `IEvidenciaArquivosClient`. Assim, a relatorios-api não lê o esquema nem o armazenamento da evidencia-api (ADR-010).
- **Captura:** `ProcessarCapturaUseCase` não importa Playwright, SQS nem `pg`.
- **Créditos:** `ReservarCreditoUseCase` depende de `IUnidadeDeTrabalhoCreditos`. Quem abre a transação e trava a linha é o `PostgresUnidadeDeTrabalhoCreditos`.
- **Conclusão:** `ConcluirRegistro` depende de `RegistroRepositorio` e `CreditosClient`, e não do Prisma nem do HTTP.
- **Front:** as telas dependem da interface `VeriditApi`. `sessao.tsx` escolhe entre a API real e a falsa.

---

## Onde ainda dá para melhorar

- **`PacoteZipService`** fica em `aplicacao/`, mas recebe a `Response` do Express e usa o `archiver` direto. É a exceção à regra das camadas. O certo seria uma porta de empacotamento, como a `IGeradorRelatorio`.
- **`ObterArquivoEvidenciaUseCase`** escolhe o arquivo com `if` por nome e guarda a lista de tipos de conteúdo. Um tipo de arquivo novo pede edição ali.
- **`MODOS_CAPTURA`** está repetido em três serviços. A repetição evita acoplar os serviços, mas um modo novo precisa entrar nos três.
- **A registro-api tem uma cópia própria do `JwtAuthGuard`**, em vez de usar a da biblioteca `compartilhado`. Essa cópia consulta o PostgreSQL direto, sem a porta `ITokensRevogados`.
