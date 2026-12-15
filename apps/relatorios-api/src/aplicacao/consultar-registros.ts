import { Inject, Injectable } from '@nestjs/common';
import { RegistroNaoEncontrado } from '../dominio/erros';
import { REGISTRO_REPOSITORIO, RegistroRepositorio } from '../dominio/portas';
import { DadosRegistro, Registro } from '../dominio/registro';

/**
 * Regra única de acesso a um registro (REQ13 e REQ14): só o dono vê.
 * Registro de outro usuário responde "não encontrado", e não "acesso negado",
 * para não revelar que aquele id existe.
 */
export async function buscarRegistroDoUsuario(registros: RegistroRepositorio, id: string, userId: string): Promise<Registro> {
  const registro = await registros.buscarPorId(id);
  if (!registro || !registro.pertenceA(userId)) throw new RegistroNaoEncontrado();
  return registro;
}

/** REQ12 — Listar registros (comp. 18 Consulta): só os do próprio usuário, mais novos primeiro. */
@Injectable()
export class ListarRegistros {
  constructor(@Inject(REGISTRO_REPOSITORIO) private readonly registros: RegistroRepositorio) {}

  async executar(userId: string): Promise<DadosRegistro[]> {
    const lista = await this.registros.listarPorUsuario(userId);
    return lista.map((r) => r.paraDados());
  }
}

/** REQ13 — Detalhes do registro (comp. 18 Consulta). */
@Injectable()
export class DetalharRegistro {
  constructor(@Inject(REGISTRO_REPOSITORIO) private readonly registros: RegistroRepositorio) {}

  async executar(id: string, userId: string): Promise<DadosRegistro> {
    return (await buscarRegistroDoUsuario(this.registros, id, userId)).paraDados();
  }
}
