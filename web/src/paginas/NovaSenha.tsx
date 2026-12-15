import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Botao, Campo, Erro } from '../componentes/base';
import { IconeCadeado } from '../componentes/icones';
import { MolduraEntrada } from '../componentes/Moldura';
import { useSessao } from '../sessao';

/** REQ02 — Nova senha: aberta pelo link do e-mail (/nova-senha?token=...). */
export function NovaSenha() {
  const { api } = useSessao();
  const navegar = useNavigate();
  const token = useSearchParams()[0].get('token') ?? '';
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<unknown>(null);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const senha = String(f.get('senha') ?? '');

    if (senha !== String(f.get('confirmacao') ?? '')) {
      setErro(new Error('As senhas não conferem.'));
      return;
    }

    setCarregando(true);
    setErro(null);
    try {
      await api.redefinirSenha(token, senha);
      navegar('/entrar', { state: { senhaTrocada: true } });
    } catch (falha) {
      setErro(falha);
      setCarregando(false);
    }
  }

  return (
    <MolduraEntrada>
      <h1 className="text-3xl font-bold">Nova senha</h1>
      {token ? (
        <>
          <p className="mt-2 text-[15px] text-apagado">Escolha a senha nova da sua conta.</p>
          <form onSubmit={enviar} className="mt-8 space-y-5">
            <Campo rotulo="Senha nova" name="senha" type="password" autoComplete="new-password" minLength={8} required icone={<IconeCadeado />} ajuda="Mínimo de 8 caracteres" />
            <Campo rotulo="Confirmar senha" name="confirmacao" type="password" autoComplete="new-password" required icone={<IconeCadeado />} />
            <Erro erro={erro} />
            <Botao type="submit" carregando={carregando} className="w-full">
              Salvar senha nova
            </Botao>
          </form>
        </>
      ) : (
        <p className="mt-6 rounded-md bg-erro-claro px-3 py-2 text-sm text-erro">Este link está incompleto. Peça a recuperação de novo.</p>
      )}
      <p className="mt-8 border-t border-borda pt-6 text-center text-sm text-apagado">
        <Link to="/recuperar-senha" className="font-semibold text-laranja hover:underline">
          Pedir outro link
        </Link>
      </p>
    </MolduraEntrada>
  );
}
