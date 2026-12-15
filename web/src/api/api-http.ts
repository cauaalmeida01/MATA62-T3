import { ArquivoBaixado, ErroApi, VeriditApi } from './tipos';

/** Implementação real: fala com o Nginx (rotas públicas de docs/contratos.md). */
export function criarApiHttp(base = '/api'): VeriditApi {
  async function chamar<T>(caminho: string, opcoes: { metodo?: string; token?: string; corpo?: unknown } = {}): Promise<T> {
    const resposta = await fetch(`${base}${caminho}`, {
      method: opcoes.metodo ?? 'GET',
      headers: {
        ...(opcoes.corpo !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opcoes.token ? { authorization: `Bearer ${opcoes.token}` } : {}),
      },
      body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
    });

    if (!resposta.ok) {
      const corpo = await resposta.json().catch(() => null);
      throw new ErroApi(resposta.status, corpo?.erro?.codigo ?? 'ERRO_INTERNO', corpo?.erro?.mensagem ?? 'Não foi possível falar com o servidor');
    }
    if (resposta.status === 204) return undefined as T;
    const texto = await resposta.text();
    return (texto ? JSON.parse(texto) : undefined) as T;
  }

  /** Baixa um arquivo gerado pelo back. O nome vem do Content-Disposition; se faltar, usa o padrão. */
  async function baixar(caminho: string, token: string, nomePadrao: string): Promise<ArquivoBaixado> {
    const resposta = await fetch(`${base}${caminho}`, { headers: { authorization: `Bearer ${token}` } });
    if (!resposta.ok) {
      const corpo = await resposta.json().catch(() => null);
      throw new ErroApi(resposta.status, corpo?.erro?.codigo ?? 'ERRO_INTERNO', corpo?.erro?.mensagem ?? 'Não foi possível baixar o arquivo');
    }
    const nome = /filename="([^"]+)"/.exec(resposta.headers.get('content-disposition') ?? '')?.[1];
    return { conteudo: await resposta.blob(), nome: nome ?? nomePadrao };
  }

  return {
    cadastrar: (dados) => chamar('/contas', { metodo: 'POST', corpo: dados }),
    entrar: (email, senha) => chamar('/sessoes', { metodo: 'POST', corpo: { email, senha } }),
    sair: (token) => chamar('/sessoes/atual', { metodo: 'DELETE', token }),
    recuperarSenha: (email) => chamar('/senhas/recuperacao', { metodo: 'POST', corpo: { email } }),
    redefinirSenha: (token, novaSenha) => chamar('/senhas/redefinicao', { metodo: 'POST', corpo: { token, novaSenha } }),
    saldo: (token) => chamar('/creditos/saldo', { token }),
    solicitarRegistro: (token, url, titulo, modo = 'TELA') => chamar('/solicitacoes', { metodo: 'POST', token, corpo: { url, titulo, modo } }),
    statusSolicitacao: (token, id) => chamar(`/solicitacoes/${encodeURIComponent(id)}`, { token }),
    listarRegistros: (token) => chamar('/registros', { token }),
    detalharRegistro: (token, id) => chamar(`/registros/${encodeURIComponent(id)}`, { token }),
    baixarRelatorio: (token, id) => baixar(`/registros/${encodeURIComponent(id)}/relatorio.pdf`, token, `relatorio-${id}.pdf`),
    baixarPacote: (token, id) => baixar(`/registros/${encodeURIComponent(id)}/pacote.zip`, token, `veridit-${id}.zip`),
    baixarArquivoRegistro: async (token, registroId, nome) =>
      (await baixar(`/registros/${encodeURIComponent(registroId)}/arquivos/${encodeURIComponent(nome)}`, token, nome)).conteudo,
  };
}
