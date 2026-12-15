import { ErroApi, ModoCaptura, RegistroDetalhe, StatusSolicitacao, VeriditApi } from './tipos';

/**
 * API em memória para desenvolver o front sem o back (npm run dev:mock).
 * Simula o fluxo do contrato: a solicitação passa por PENDENTE e PROCESSANDO e vira um registro.
 */
export function criarApiFalsa(): VeriditApi {
  const usuarios = new Map<string, { senha: string; creditos: number }>();
  const tokens = new Map<string, string>(); // token -> email
  const linksSenha = new Map<string, string>(); // token do link de recuperação -> email
  const registros = new Map<string, RegistroDetalhe & { dono: string }>();
  const solicitacoes = new Map<string, { dono: string; url: string; titulo: string; modo: ModoCaptura; criadaEm: number }>();

  const espera = () => new Promise((r) => setTimeout(r, 250));
  const hash = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

  function dono(token: string) {
    const email = tokens.get(token);
    if (!email) throw new ErroApi(403, 'ACESSO_NEGADO', 'Sessão encerrada; faça login de novo');
    return email;
  }

  function avancar(id: string): StatusSolicitacao {
    const s = solicitacoes.get(id)!;
    const passou = Date.now() - s.criadaEm;
    if (passou < 1500) return 'PENDENTE';
    if (passou < 4000) return 'PROCESSANDO';
    if (!registros.has(id)) {
      const agora = new Date();
      registros.set(id, {
        id,
        dono: s.dono,
        solicitacaoId: id,
        evidenciaId: crypto.randomUUID(),
        url: s.url,
        titulo: s.titulo,
        modo: s.modo,
        inicio: new Date(s.criadaEm).toISOString(),
        fim: agora.toISOString(),
        carimbo: { fonte: registros.size % 3 === 2 ? 'RELOGIO_LOCAL' : 'FREETSA', horario: agora.toISOString() },
        criadoEm: agora.toISOString(),
        manifestoSha256: hash(),
        arquivos:
          s.modo === 'VIDEO'
            ? [
                { nome: 'captura.webm', tipo: 'VIDEO', mimeType: 'video/webm', sha256: hash(), tamanhoBytes: 2_450_112 },
                { nome: 'rede.har', tipo: 'HAR', sha256: hash(), tamanhoBytes: 1_204_558 },
              ]
            : [
                { nome: 'tela-1.png', tipo: 'TELA', sha256: hash(), tamanhoBytes: 482_113 },
                { nome: 'rede.har', tipo: 'HAR', sha256: hash(), tamanhoBytes: 1_204_558 },
              ],
      });
    }
    return 'CONCLUIDA';
  }

  return {
    async cadastrar(dados) {
      await espera();
      if (usuarios.has(dados.email)) throw new ErroApi(409, 'CONFLITO', 'Já existe uma conta com este e-mail');
      usuarios.set(dados.email, { senha: dados.senha, creditos: 5 });
    },
    async entrar(email, senha) {
      await espera();
      if (usuarios.get(email)?.senha !== senha) throw new ErroApi(403, 'ACESSO_NEGADO', 'E-mail ou senha incorretos');
      const token = crypto.randomUUID();
      tokens.set(token, email);
      return { token, expiraEm: new Date(Date.now() + 3_600_000).toISOString() };
    },
    async sair(token) {
      tokens.delete(token);
    },
    async recuperarSenha(email) {
      await espera();
      if (!usuarios.has(email)) return; // igual ao back: não revela quem tem conta
      const token = crypto.randomUUID();
      linksSenha.set(token, email);
      // Sem Mailpit no modo mock: o "e-mail" aparece no console do navegador.
      console.info(`[mock] Link de recuperação: ${location.origin}/nova-senha?token=${token}`);
    },
    async redefinirSenha(token, novaSenha) {
      await espera();
      const email = linksSenha.get(token);
      if (!email) throw new ErroApi(422, 'REGRA_VIOLADA', 'Link inválido, expirado ou já usado. Peça a recuperação de novo.');
      linksSenha.delete(token);
      usuarios.get(email)!.senha = novaSenha;
    },
    async saldo(token) {
      return { disponivel: usuarios.get(dono(token))!.creditos, reservado: 0 };
    },
    async solicitarRegistro(token, url, titulo, modo = 'TELA') {
      await espera();
      const email = dono(token);
      const usuario = usuarios.get(email)!;
      if (usuario.creditos < 1) throw new ErroApi(402, 'CREDITOS_INSUFICIENTES', 'Sem créditos disponíveis');
      usuario.creditos -= 1;
      const id = crypto.randomUUID();
      solicitacoes.set(id, { dono: email, url, titulo, modo, criadaEm: Date.now() });
      return { solicitacaoId: id, status: 'PENDENTE' };
    },
    async statusSolicitacao(token, id) {
      dono(token);
      if (!solicitacoes.has(id)) throw new ErroApi(404, 'NAO_ENCONTRADO', 'Solicitação não encontrada');
      return { solicitacaoId: id, status: avancar(id) };
    },
    async listarRegistros(token) {
      await espera();
      const email = dono(token);
      return [...registros.values()].filter((r) => r.dono === email).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
    },
    async detalharRegistro(token, id) {
      await espera();
      const r = registros.get(id);
      if (!r || r.dono !== dono(token)) throw new ErroApi(404, 'NAO_ENCONTRADO', 'Registro não encontrado');
      return r;
    },
    async baixarRelatorio(token, id) {
      await espera();
      const r = registros.get(id);
      if (!r || r.dono !== dono(token)) throw new ErroApi(404, 'NAO_ENCONTRADO', 'Registro não encontrado');
      return { conteudo: pdfDeDemonstracao(r), nome: `relatorio-${id}.pdf` };
    },
    async baixarPacote() {
      throw new ErroApi(501, 'NAO_IMPLEMENTADO', 'Download de pacote disponível apenas na API real');
    },
    async baixarArquivoRegistro(token, registroId, nome) {
      await espera();
      const r = registros.get(registroId);
      const arquivo = r?.dono === dono(token) ? r.arquivos.find((a) => a.nome === nome) : undefined;
      if (!arquivo) throw new ErroApi(404, 'NAO_ENCONTRADO', 'Arquivo não encontrado neste registro');
      if (arquivo.tipo !== 'TELA') throw new ErroApi(501, 'NAO_IMPLEMENTADO', 'O vídeo só está disponível com a API real');
      return new Blob([TELA_DE_DEMONSTRACAO], { type: 'image/svg+xml' });
    },
  };
}

const TELA_DE_DEMONSTRACAO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1366 768" width="1366" height="768">
  <rect width="100%" height="100%" fill="#e5e7eb"/>
  <text x="50%" y="50%" text-anchor="middle" font-family="sans-serif" font-size="40" fill="#374151">Captura de demonstração</text>
</svg>`;

/** PDF mínimo e válido para o modo mock: só o título e o hash do manifesto (o PDF de verdade vem da relatorios-api). */
function pdfDeDemonstracao(r: RegistroDetalhe): Blob {
  const texto = (t: string) => t.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '?');
  const linhas = ['Veridit - relatorio de demonstracao (modo mock)', `Titulo: ${r.titulo}`, `URL: ${r.url}`, `Hash do manifesto: ${r.manifestoSha256}`];
  const fluxo = `BT /F1 10 Tf 50 790 Td 14 TL ${linhas.map((l) => `(${texto(l)}) '`).join(' ')} ET`;
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${fluxo.length} >>\nstream\n${fluxo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const posicoes = objetos.map((obj, i) => {
    const pos = pdf.length;
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    return pos;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${posicoes.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([pdf], { type: 'application/pdf' });
}
