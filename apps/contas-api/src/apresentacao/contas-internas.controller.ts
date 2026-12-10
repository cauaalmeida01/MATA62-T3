import { Controller, Get, Param } from '@nestjs/common';
import { ConsultarContatoUseCase, ContatoOutput } from '../aplicacao';

/**
 * Rotas internas da contas-api (docs/contratos.md, seção 3). Só os outros serviços chamam,
 * pela rede do Docker; o Nginx devolve 404 para /api/internal.
 */
@Controller('internal/usuarios')
export class ContasInternasController {
  constructor(private readonly consultarContato: ConsultarContatoUseCase) {}

  /** Usado pelo notificacoes-worker. Usuário inexistente → 404 NAO_ENCONTRADO. */
  @Get(':id/contato')
  contato(@Param('id') usuarioId: string): Promise<ContatoOutput> {
    return this.consultarContato.executar(usuarioId);
  }
}
