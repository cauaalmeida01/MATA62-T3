# ADR-014 — Instalação na infraestrutura do cliente com uma única base de código

- **Status:** Proposta
- **Data:** 01/12/2026
- **ADRs afetadas:** emenda a ADR-006 (infraestrutura local) e a ADR-005 do T2 (implantação)

## Contexto

A demanda do cliente diz que algumas instituições vão exigir rodar o Veridit na própria infraestrutura, operado pela própria equipe de TI. As evidências geradas lá devem valer tanto quanto as do ambiente do Veridit, e não deve ser preciso manter versões distintas do software.

A ADR-006 já deixou parte do caminho pronto:

- o sistema sobe com `docker compose up`, um contêiner por serviço, construído a partir do `Dockerfile` da raiz;
- os adaptadores de fila e de armazenamento falam as APIs do SQS e do S3. O que muda entre ElasticMQ e SQS, ou entre RustFS e S3, são as variáveis de ambiente (`SQS_ENDPOINT`, `FILA_CAPTURA_URL`, `S3_ENDPOINT`, `S3_BUCKET_EVIDENCIAS` e credenciais), não o código;
- chaves e segredos já ficam em variáveis de ambiente (ADR-007).

Falta o resto: hoje as imagens são construídas na máquina de quem roda o compose, sem versão publicada, e só a relatorios-api tem migrações versionadas.

## Decisão

- **Um único artefato versionado.** Cada versão do Veridit é um conjunto de imagens Docker com a mesma tag (proposto: versão semântica, por exemplo `1.4.0`), publicadas num registro de imagens. A nuvem do Veridit e as instituições rodam as mesmas imagens.
- **O que muda entre instalações é a configuração, nunca o código.** Perfis de implantação são conjuntos de variáveis de ambiente (proposto: `PERFIL_IMPLANTACAO=NUVEM_VERIDIT` ou `INSTALACAO_CLIENTE`). Exemplos do que o perfil define: endpoints da fila, do armazenamento e da ACT; modo de inquilino (na instituição, um silo só, ADR-013); se o fallback de carimbo é permitido (não é, em nenhum dos dois, ADR-015).
- **Proibido fork por cliente.** Uma exigência de uma instituição que não cabe em configuração entra no produto para todos, atrás de uma opção, ou não entra.
- **O que a instituição recebe:** as imagens da versão, as migrações versionadas de todos os serviços (ADR-013), um arquivo de exemplo das variáveis e um guia de operação (subir, atualizar, fazer backup, conferir o Object Lock).
- **Atualizações seguem a mesma versão para todos.** A instituição pode atrasar a atualização, mas não recebe uma versão só dela. Cada versão declara de qual versão anterior se pode atualizar.
- **Requisitos mínimos da infraestrutura da instituição:** PostgreSQL 16, uma fila compatível com a API do SQS, um armazenamento compatível com a API do S3 com Object Lock em modo COMPLIANCE, e saída de rede para a ACT (ADR-015). Quem não tem fila ou armazenamento próprios pode usar os mesmos ElasticMQ e RustFS da ADR-006.

## Alternativas consideradas

1. **Uma versão por instituição (fork).** Descartada: a própria demanda proíbe, e cada correção de segurança teria de ser portada N vezes.
2. **Kubernetes com Helm como forma única de entrega.** Adiada: é o padrão de mercado, mas exige que a TI de cada instituição opere Kubernetes. As mesmas imagens podem ganhar um chart depois, sem mudar o código.
3. **Pacote instalável no sistema operacional (`.deb`, `.rpm`).** Descartada: o Veridit depende do Chromium, do PostgreSQL e de uma fila; contêineres já resolvem essas dependências.
4. **Só nuvem do Veridit, com uma região ou conta dedicada para cada instituição.** Descartada: atende o isolamento da ADR-013, mas não a exigência de rodar na infraestrutura da própria instituição.

## Justificativa

A ADR-006 trocou serviços da AWS por equivalentes locais mudando só variáveis de ambiente. A mesma propriedade permite que o Veridit rode na infraestrutura de uma instituição. Publicar as imagens com versão e tornar as migrações versionadas são os passos que faltam para que "rodar em outro lugar" seja operar, e não adaptar o código.

## Consequências

**Positivas**
- Uma base de código, um processo de build e uma versão de cada vez para corrigir.
- A instituição controla dados e infraestrutura sem perder atualizações.
- A nuvem do Veridit passa a ser só mais uma instalação, com o próprio perfil.

**Negativas**
- Compatibilidade entre versões vira obrigação: migrações não podem quebrar dados, e a fila precisa aceitar mensagens da versão anterior durante a atualização (como a `versao` da mensagem, ADR-012).
- O suporte depende do que a TI da instituição relata; o Veridit não vê os logs dela.
- O isolamento da captura (ADR-009) depende do que a instituição oferece: o Chromium precisa de recursos e de rede de saída para a internet, e uma página maliciosa roda dentro da rede da instituição. O bloqueio de SSRF passa a proteger a rede dela, e a lista de endereços internos pode precisar de configuração.
- A TI da instituição tem acesso de administrador ao banco e ao relógio do servidor. Por isso a validade jurídica não pode depender deles (ADR-015).

## Requisitos e restrições relacionados

- Demanda do cliente de 01/12/2026, item 4.
- Top 4: Disponibilidade, Segurança e Auditabilidade.
- Enunciado do T3: README com instruções para rodar o sistema.

## Escopo no T3

**Implementar agora**
- Dar nome e versão às imagens no `docker-compose.yml` (campo `image` com uma tag, ao lado do `build`), para o compose já produzir o artefato versionado que esta ADR descreve.
- O resto desta ADR é rumo, não código. O que já existe (fila e armazenamento configurados por endpoint, segredos em variáveis) é o ponto de partida.

**Não dá tempo**
- Publicar imagens versionadas num registro: exige conta num registro e um pipeline de CI que o projeto não tem.
- Variável `PERFIL_IMPLANTACAO` e os perfis: só faz sentido quando houver diferenças reais entre perfis (modo de inquilino da ADR-013, ACT da ADR-015).
- Migrações versionadas em todos os serviços: é o mesmo item da ADR-013.
- Guia de operação para a TI das instituições: depende das migrações e do processo de atualização definidos.
- Política de compatibilidade entre versões e testes de atualização: exige ter pelo menos duas versões publicadas.
- Object Lock em COMPLIANCE: no compose é GOVERNANCE de 1 dia, de propósito, para a demonstração (ADR-006).
