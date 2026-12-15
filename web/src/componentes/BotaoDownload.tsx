import { useState } from 'react';
import { ArquivoBaixado } from '../api/tipos';
import { Botao } from './base';
import { IconeDownload } from './icones';

/** Entrega um arquivo gerado pelo back ao navegador, como um download. */
export function salvarArquivo({ conteudo, nome }: ArquivoBaixado) {
  const url = URL.createObjectURL(conteudo);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revogar na hora pode cancelar o download em alguns navegadores.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Botão de download com "Aguarde…" e mensagem de erro.
 * Serve para o relatório (REQ14) e para o pacote ZIP (REQ15): cada um só passa
 * a função que busca o arquivo na VeriditApi.
 */
export function BotaoDownload({
  rotulo,
  baixar,
  variante = 'contorno',
}: {
  rotulo: string;
  baixar: () => Promise<ArquivoBaixado>;
  variante?: 'primario' | 'contorno';
}) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function aoClicar() {
    setBaixando(true);
    setErro(null);
    try {
      salvarArquivo(await baixar());
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível baixar o arquivo');
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Botao type="button" variante={variante} carregando={baixando} onClick={aoClicar}>
        <IconeDownload className="h-4 w-4" />
        {rotulo}
      </Botao>
      {erro && (
        <p role="alert" className="text-sm text-erro">
          {erro}
        </p>
      )}
    </div>
  );
}
