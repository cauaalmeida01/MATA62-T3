#!/usr/bin/env node
/**
 * Teste ponta a ponta do Veridit, contra o stack no ar (docker compose up --build).
 *
 *   npm run e2e
 *
 * Usa só fetch e módulos nativos do Node 22, mais `unzip` e `openssl` do sistema.
 * Só fala com o Nginx e com a API do Mailpit, como faria um usuário de verdade.
 * Cria usuários e registros novos a cada execução e não apaga nada.
 *
 * Variáveis opcionais: E2E_URL, E2E_MAILPIT, E2E_SITE, E2E_TIMEOUT_MS (espera de cada captura).
 */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const executar = promisify(execFile);

const BASE = (process.env.E2E_URL ?? 'http://localhost:8080').replace(/\/+$/, '');
const MAILPIT = (process.env.E2E_MAILPIT ?? 'http://localhost:8025/api/v1').replace(/\/+$/, '');
const SITE = process.env.E2E_SITE ?? 'https://example.com';
const ESPERA_CAPTURA_MS = Number(process.env.E2E_TIMEOUT_MS ?? 120_000);
const ESPERA_EMAIL_MS = 30_000;
const FREETSA = 'https://freetsa.org/files';
const SHA256 = /^[0-9a-f]{64}$/;

// ---------------------------------------------------------------- apoio

const resultados = [];

/** Roda um passo e segue mesmo se ele falhar. O passo pode devolver um aviso para o resumo. */
async function passo(letra, nome, trabalho) {
  const inicio = Date.now();
  let situacao = 'OK';
  let detalhe = '';
  try {
    detalhe = (await trabalho()) ?? '';
  } catch (erro) {
    situacao = 'FALHOU';
    detalhe = erro instanceof Error ? erro.message : String(erro);
  }
  const segundos = ((Date.now() - inicio) / 1000).toFixed(1);
  resultados.push({ letra, nome, situacao });
  console.log(`${situacao.padEnd(6)} ${letra}. ${nome} (${segundos}s)${detalhe ? `\n         ${detalhe}` : ''}`);
}

async function chamar(metodo, caminho, { token, corpo } = {}) {
  return fetch(`${BASE}/api${caminho}`, {
    method: metodo,
    headers: {
      ...(corpo ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
}

/** Confere o status e devolve a resposta; no erro, mostra o corpo que veio. */
async function esperarStatus(resposta, esperado, contexto) {
  if (resposta.status !== esperado) {
    const corpo = (await resposta.text()).slice(0, 300);
    throw new Error(`${contexto}: esperava ${esperado}, veio ${resposta.status} ${corpo}`);
  }
  return resposta;
}

const json = async (promessa, status, contexto) => (await esperarStatus(await promessa, status, contexto)).json();

async function aguardar(descricao, limiteMs, consultar) {
  const fim = Date.now() + limiteMs;
  for (;;) {
    const valor = await consultar();
    if (valor) return valor;
    if (Date.now() >= fim) throw new Error(`${descricao}: nada em ${limiteMs / 1000}s`);
    await new Promise((ok) => setTimeout(ok, 1000));
  }
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** CPF aleatório com dígitos verificadores válidos (o cadastro recusa CPF inválido ou repetido). */
function gerarCpf() {
  const digitos = [randomInt(1, 10), ...Array.from({ length: 8 }, () => randomInt(0, 10))];
  for (const tamanho of [9, 10]) {
    const soma = digitos.slice(0, tamanho).reduce((total, d, i) => total + d * (tamanho + 1 - i), 0);
    digitos.push(((soma * 10) % 11) % 10);
  }
  return digitos.join('');
}

async function criarUsuario(nome) {
  const usuario = { nome, email: `e2e-${randomUUID()}@exemplo.com`, senha: 'senha-e2e-123' };
  await json(
    chamar('POST', '/contas', { corpo: { ...usuario, cpf: gerarCpf(), tipo: 'COMUM' } }),
    201,
    'cadastro',
  );
  usuario.token = await entrar(usuario.email, usuario.senha);
  return usuario;
}

async function entrar(email, senha) {
  const sessao = await json(chamar('POST', '/sessoes', { corpo: { email, senha } }), 201, 'login');
  assert.ok(sessao.token, 'login não devolveu token');
  return sessao.token;
}

const lerSaldo = (usuario) => json(chamar('GET', '/creditos/saldo', { token: usuario.token }), 200, 'saldo');

/** Pede o registro, espera concluir e devolve o detalhe. */
async function registrar(usuario, modo, titulo) {
  const { solicitacaoId } = await json(
    chamar('POST', '/solicitacoes', { token: usuario.token, corpo: { url: SITE, titulo, modo } }),
    202,
    'solicitação',
  );
  await aguardar(`captura ${modo} (${solicitacaoId}) não ficou CONCLUIDA`, ESPERA_CAPTURA_MS, async () => {
    const s = await json(chamar('GET', `/solicitacoes/${solicitacaoId}`, { token: usuario.token }), 200, 'status');
    if (s.status === 'FALHOU') throw new Error(`a captura ${modo} terminou em FALHOU: ${JSON.stringify(s)}`);
    return s.status === 'CONCLUIDA';
  });
  const lista = await json(chamar('GET', '/registros', { token: usuario.token }), 200, 'lista');
  const resumo = lista.find((r) => r.titulo === titulo);
  assert.ok(resumo, `o registro "${titulo}" não apareceu na lista`);
  const detalhe = await json(chamar('GET', `/registros/${resumo.id}`, { token: usuario.token }), 200, 'detalhe');
  assert.equal(detalhe.solicitacaoId, solicitacaoId, 'o detalhe é de outra solicitação');
  return { resumo, detalhe };
}

async function baixar(usuario, registroId, arquivo) {
  const resposta = await esperarStatus(
    await chamar('GET', `/registros/${registroId}/${arquivo}`, { token: usuario.token }),
    200,
    arquivo,
  );
  return Buffer.from(await resposta.arrayBuffer());
}

/** Espera no Mailpit um e-mail para o endereço cujo assunto contém o trecho. */
function esperarEmail(para, trechoAssunto) {
  return aguardar(`e-mail "${trechoAssunto}" para ${para}`, ESPERA_EMAIL_MS, async () => {
    const busca = await fetch(`${MAILPIT}/search?query=${encodeURIComponent(`to:"${para}"`)}`);
    if (!busca.ok) throw new Error(`Mailpit respondeu ${busca.status}`);
    const { messages } = await busca.json();
    const achado = messages.find((m) => m.Subject.includes(trechoAssunto));
    if (!achado) return null;
    const mensagem = await fetch(`${MAILPIT}/message/${achado.ID}`);
    if (!mensagem.ok) throw new Error(`Mailpit respondeu ${mensagem.status}`);
    return mensagem.json();
  });
}

function exigir(valor, passoAnterior) {
  if (!valor) throw new Error(`depende do passo ${passoAnterior}, que falhou`);
  return valor;
}

/** Baixa um certificado da FreeTSA; null se não houver internet ou o site não responder. */
async function baixarCertificado(nome) {
  try {
    const resposta = await fetch(`${FREETSA}/${nome}`, { signal: AbortSignal.timeout(15_000) });
    return resposta.ok ? Buffer.from(await resposta.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Mesmo comando do LEIA-ME.txt do ZIP. Devolve o texto para o resumo. */
async function conferirCarimbo(pasta, fonte) {
  if (fonte !== 'FREETSA') return `AVISO: carimbo ${fonte} (a FreeTSA não respondeu na captura); não há token para o openssl`;
  const certificados = { 'cacert.pem': await baixarCertificado('cacert.pem'), 'tsa.crt': await baixarCertificado('tsa.crt') };
  for (const [nome, conteudo] of Object.entries(certificados)) {
    if (!conteudo) return `AVISO: não deu para baixar ${nome} da FreeTSA; openssl ts -verify não foi executado`;
    await writeFile(join(pasta, nome), conteudo);
  }
  const { stdout, stderr } = await executar(
    'openssl',
    ['ts', '-verify', '-token_in', '-in', 'carimbo.tst', '-data', 'manifesto.json', '-CAfile', 'cacert.pem', '-untrusted', 'tsa.crt'],
    { cwd: pasta },
  );
  assert.match(stdout + stderr, /Verification: OK/, 'o openssl não confirmou o carimbo');
  return 'openssl ts -verify: Verification: OK';
}

// ---------------------------------------------------------------- passos

console.log(`Veridit, teste ponta a ponta em ${BASE} (e-mails em ${MAILPIT})\n`);

let ana;
let saldoInicial;
let tela;
const tituloTela = `E2E tela ${randomUUID().slice(0, 8)}`;
const tituloVideo = `E2E vídeo ${randomUUID().slice(0, 8)}`;

await passo('a', 'cadastro, login e saldo inicial', async () => {
  const usuario = await criarUsuario('Ana E2E');
  const saldo = await lerSaldo(usuario);
  assert.ok(saldo.disponivel >= 2, `o teste precisa de 2 créditos e o saldo inicial é ${saldo.disponivel}`);
  assert.equal(saldo.reservado, 0, 'conta nova com crédito reservado');
  ana = usuario;
  saldoInicial = saldo.disponivel;
  return `${ana.email}, ${saldoInicial} créditos`;
});

await passo('b', 'registro em modo TELA até CONCLUIDA, com 1 crédito a menos', async () => {
  exigir(ana, 'a');
  tela = await registrar(ana, 'TELA', tituloTela);
  const saldo = await lerSaldo(ana);
  assert.deepEqual(saldo, { ...saldo, disponivel: saldoInicial - 1, reservado: 0 }, 'saldo errado depois do registro');
  return `saldo ${saldoInicial} -> ${saldo.disponivel}`;
});

await passo('c', 'lista e detalhe com modo, hashes e carimbo', async () => {
  const { resumo, detalhe } = exigir(tela, 'b');
  assert.equal(resumo.modo, 'TELA', 'modo errado na lista');
  assert.equal(detalhe.modo, 'TELA', 'modo errado no detalhe');
  assert.match(detalhe.manifestoSha256, SHA256, 'hash do manifesto inválido');
  assert.ok(detalhe.arquivos.some((a) => a.tipo === 'TELA'), 'sem screenshot no detalhe');
  for (const arquivo of detalhe.arquivos) assert.match(arquivo.sha256, SHA256, `hash inválido em ${arquivo.nome}`);
  assert.ok(['FREETSA', 'RELOGIO_LOCAL'].includes(detalhe.carimbo.fonte), `carimbo desconhecido: ${detalhe.carimbo.fonte}`);
  assert.ok(!Number.isNaN(Date.parse(detalhe.carimbo.horario)), 'horário do carimbo inválido');
  return `${detalhe.arquivos.map((a) => a.nome).join(', ')}; carimbo ${detalhe.carimbo.fonte}`;
});

await passo('d', 'relatório em PDF', async () => {
  const pdf = await baixar(ana, exigir(tela, 'b').detalhe.id, 'relatorio.pdf');
  assert.equal(pdf.subarray(0, 4).toString('latin1'), '%PDF', 'o arquivo não começa com %PDF');
  return `${pdf.length} bytes`;
});

await passo('e', 'pacote ZIP: hashes conferem com o manifesto e carimbo validado', async () => {
  const { detalhe } = exigir(tela, 'b');
  const pasta = await mkdtemp(join(tmpdir(), 'veridit-e2e-'));
  try {
    await writeFile(join(pasta, 'pacote.zip'), await baixar(ana, detalhe.id, 'pacote.zip'));
    await executar('unzip', ['-q', 'pacote.zip'], { cwd: pasta });

    const bytesManifesto = await readFile(join(pasta, 'manifesto.json'));
    assert.equal(sha256(bytesManifesto), detalhe.manifestoSha256, 'o manifesto do ZIP não é o do detalhe');
    const { arquivos } = JSON.parse(bytesManifesto.toString('utf8'));
    assert.deepEqual(
      arquivos.map((a) => a.nome).sort(),
      detalhe.arquivos.map((a) => a.nome).sort(),
      'manifesto e detalhe listam arquivos diferentes',
    );
    for (const { nome, sha256: esperado } of arquivos) {
      assert.equal(sha256(await readFile(join(pasta, 'arquivos', nome))), esperado, `SHA-256 de ${nome} não confere`);
    }
    return `${arquivos.length} arquivos conferidos; ${await conferirCarimbo(pasta, detalhe.carimbo.fonte)}`;
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

await passo('f', 'e-mail da captura de tela no Mailpit', async () => {
  const { detalhe } = exigir(tela, 'b');
  const email = await esperarEmail(ana.email, tituloTela);
  assert.match(email.Subject, /^Sua captura de tela foi concluída/);
  assert.ok(email.Text.includes(detalhe.id), 'o e-mail não traz o link do registro');
  assert.ok(email.Text.includes(detalhe.manifestoSha256), 'o e-mail não traz o hash do manifesto');
  return email.Subject;
});

await passo('g', 'registro em modo VIDEO, com .webm baixável só pelo dono e e-mail de vídeo', async () => {
  exigir(ana, 'a');
  const { resumo, detalhe } = await registrar(ana, 'VIDEO', tituloVideo);
  assert.equal(resumo.modo, 'VIDEO', 'modo errado na lista');
  assert.equal(detalhe.modo, 'VIDEO', 'modo errado no detalhe');
  const webm = detalhe.arquivos.find((a) => a.nome.endsWith('.webm'));
  assert.ok(webm, 'sem arquivo .webm no detalhe');
  assert.equal(webm.tipo, 'VIDEO');

  // Rota que alimenta o player do detalhe.
  const caminho = `/registros/${detalhe.id}/arquivos/${encodeURIComponent(webm.nome)}`;
  const arquivo = await esperarStatus(await chamar('GET', caminho, { token: ana.token }), 200, 'vídeo com token');
  assert.equal(arquivo.headers.get('content-type'), 'video/webm');
  const bytes = Buffer.from(await arquivo.arrayBuffer());
  assert.ok(bytes.length > 0, 'o vídeo veio vazio');
  assert.equal(sha256(bytes), webm.sha256, 'o vídeo baixado não confere com o hash do detalhe');
  await esperarStatus(await chamar('GET', caminho), 403, 'vídeo sem token');
  const outra = await criarUsuario('Carla E2E');
  await esperarStatus(await chamar('GET', caminho, { token: outra.token }), 404, 'vídeo com token de outro usuário');

  const email = await esperarEmail(ana.email, tituloVideo);
  assert.match(email.Subject, /^Sua gravação em vídeo foi concluída/);
  assert.ok(email.Text.includes('Sua gravação em vídeo foi concluída'), 'o corpo do e-mail não fala em vídeo');
  return `${webm.nome} (${bytes.length} bytes, 403 sem token, 404 para outro usuário); ${email.Subject}`;
});

await passo('h', 'registro de outro usuário: detalhe, PDF e ZIP dão 404', async () => {
  const { id } = exigir(tela, 'b').detalhe;
  const bia = await criarUsuario('Bia E2E');
  for (const caminho of ['', '/relatorio.pdf', '/pacote.zip']) {
    await esperarStatus(await chamar('GET', `/registros/${id}${caminho}`, { token: bia.token }), 404, caminho || 'detalhe');
  }
  const lista = await json(chamar('GET', '/registros', { token: bia.token }), 200, 'lista');
  assert.deepEqual(lista, [], 'a lista de um usuário novo deveria estar vazia');
});

await passo('i', 'recuperação de senha pelo link do e-mail', async () => {
  exigir(ana, 'a');
  const novaSenha = 'senha-nova-e2e-456';
  await esperarStatus(await chamar('POST', '/senhas/recuperacao', { corpo: { email: ana.email } }), 202, 'pedido do link');
  const email = await esperarEmail(ana.email, 'Recuperação de senha');
  const link = email.Text.match(/https?:\/\/\S+\/nova-senha\?token=\S+/)?.[0];
  assert.ok(link, 'o e-mail não traz o link de nova senha');
  const token = new URL(link).searchParams.get('token');

  const redefinir = () => chamar('POST', '/senhas/redefinicao', { corpo: { token, novaSenha } });
  await esperarStatus(await redefinir(), 204, 'troca da senha');
  const antiga = await chamar('POST', '/sessoes', { corpo: { email: ana.email, senha: ana.senha } });
  await esperarStatus(antiga, 403, 'login com a senha antiga');
  ana.senha = novaSenha;
  ana.token = await entrar(ana.email, novaSenha);
  await esperarStatus(await redefinir(), 422, 'mesmo link de novo');
});

await passo('j', 'logout: o token antigo dá 403 em todos os serviços', async () => {
  exigir(ana, 'a');
  const rotas = ['/registros', '/creditos/saldo', `/solicitacoes/${tela?.detalhe.solicitacaoId ?? randomUUID()}`];
  await esperarStatus(await chamar('GET', rotas[0], { token: ana.token }), 200, 'token antes do logout');
  await esperarStatus(await chamar('DELETE', '/sessoes/atual', { token: ana.token }), 204, 'logout');
  for (const rota of rotas) {
    await esperarStatus(await chamar('GET', rota, { token: ana.token }), 403, `${rota} depois do logout`);
  }
});

// ---------------------------------------------------------------- resumo

const falhas = resultados.filter((r) => r.situacao !== 'OK');
console.log(`\nResumo: ${resultados.length - falhas.length} de ${resultados.length} passos OK`);
for (const { letra, nome } of falhas) console.log(`  FALHOU ${letra}. ${nome}`);
process.exitCode = falhas.length ? 1 : 0;
