import { useEffect, useState } from 'react';
import { Erro, useCarregar } from './base';
import { useSessao } from '../sessao';

/**
 * Endereço local (blob:) de um arquivo do registro. <video> e <img> não mandam o
 * Authorization, então o arquivo é baixado com o token e entregue ao navegador daqui.
 */
function useArquivoRegistro(registroId: string, nome: string) {
  const { api } = useSessao();
  const { dados: conteudo, erro } = useCarregar((t) => api.baixarArquivoRegistro(t, registroId, nome), [registroId, nome]);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!conteudo) return;
    const endereco = URL.createObjectURL(conteudo);
    setUrl(endereco);
    return () => URL.revokeObjectURL(endereco);
  }, [conteudo]);

  return { url, erro };
}

interface Props {
  registroId: string;
  nome: string;
}

export function VideoDoRegistro({ registroId, nome }: Props) {
  const { url, erro } = useArquivoRegistro(registroId, nome);
  const [naoToca, setNaoToca] = useState(false);

  if (erro || naoToca) {
    return (
      <div className="p-4">
        <Erro erro={erro ?? new Error('O navegador não conseguiu tocar este vídeo. Ele também está no pacote ZIP.')} />
      </div>
    );
  }
  if (!url) return <p className="p-4 text-sm text-apagado">Carregando vídeo…</p>;
  return <video controls src={url} onError={() => setNaoToca(true)} className="block max-h-[540px] w-full bg-black" />;
}

/** Miniatura do screenshot; clicar abre a imagem inteira em outra aba. */
export function ImagemDoRegistro({ registroId, nome }: Props) {
  const { url, erro } = useArquivoRegistro(registroId, nome);

  if (erro) {
    return (
      <div className="p-4">
        <Erro erro={erro} />
      </div>
    );
  }
  if (!url) return <p className="p-4 text-sm text-apagado">Carregando imagem…</p>;
  return (
    <a href={url} target="_blank" rel="noreferrer" title="Abrir a imagem inteira">
      <img src={url} alt={`Captura de tela ${nome}`} className="block max-h-[360px] w-full object-cover object-top" />
    </a>
  );
}
