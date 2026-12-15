import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { RedefinirSenhaUseCase, SolicitarRecuperacaoSenhaUseCase } from '../aplicacao';
import { RedefinirSenhaDto, SolicitarRecuperacaoSenhaDto } from './dtos';

/** REQ02 Recuperar senha (docs/contratos.md, seção 2). Rotas públicas: quem esqueceu a senha não tem token. */
@Controller('senhas')
export class SenhasController {
  constructor(
    private readonly solicitar: SolicitarRecuperacaoSenhaUseCase,
    private readonly redefinir: RedefinirSenhaUseCase,
  ) {}

  /** Sempre 202, exista ou não a conta. */
  @Post('recuperacao')
  @HttpCode(HttpStatus.ACCEPTED)
  async recuperacao(@Body() dto: SolicitarRecuperacaoSenhaDto): Promise<void> {
    await this.solicitar.executar(dto);
  }

  @Post('redefinicao')
  @HttpCode(HttpStatus.NO_CONTENT)
  async redefinicao(@Body() dto: RedefinirSenhaDto): Promise<void> {
    await this.redefinir.executar(dto);
  }
}
