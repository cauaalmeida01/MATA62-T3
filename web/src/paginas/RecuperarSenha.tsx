import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Botao, Campo, Erro } from '../componentes/base';
import { IconeEmail } from '../componentes/icones';
import { MolduraEntrada } from '../componentes/Moldura';
import { useSessao } from '../sessao';

/** REQ02 — Recuperar senha: pede o link por e-mail. */
export function RecuperarSenha() {
  const { api } = useSessao();
  const [enviadoPara, setEnviadoPara] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<unknown>(null);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim();
    setCarregando(true);
    setErro(null);
    try {
      await api.recuperarSenha(email);
      setEnviadoPara(email);
    } catch (falha) {
      setErro(falha);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <MolduraEntrada>
      <h1 className="text-3xl font-bold">Recuperar senha</h1>
      {enviadoPara ? (
        // A mesma mensagem para qualquer e-mail: a tela não revela quem tem conta.
        <p className="mt-6 rounded-md bg-sucesso-claro px-3 py-2 text-sm text-sucesso">
          Se existir uma conta com {enviadoPara}, enviamos um link para criar uma senha nova. Ele vale por 30 minutos.
        </p>
      ) : (
        <>
          <p className="mt-2 text-[15px] text-apagado">Informe o e-mail da conta. Enviaremos um link para criar uma senha nova.</p>
          <form onSubmit={enviar} className="mt-8 space-y-5">
            <Campo rotulo="E-mail" name="email" type="email" autoComplete="email" required icone={<IconeEmail />} />
            <Erro erro={erro} />
            <Botao type="submit" carregando={carregando} className="w-full">
              Enviar link
            </Botao>
          </form>
        </>
      )}
      <p className="mt-8 border-t border-borda pt-6 text-center text-sm text-apagado">
        Lembrou a senha?{' '}
        <Link to="/entrar" className="font-semibold text-laranja hover:underline">
          Entrar
        </Link>
      </p>
    </MolduraEntrada>
  );
}
