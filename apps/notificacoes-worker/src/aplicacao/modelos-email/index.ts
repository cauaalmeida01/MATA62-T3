import { CatalogoModelosEmail, ModeloEmail, TipoNotificacao } from '../../dominio';
import { RecuperacaoSenhaModelo } from './recuperacao-senha.modelo';
import { RegistroConcluidoModelo } from './registro-concluido.modelo';
import { RegistroFalhouModelo } from './registro-falhou.modelo';

export * from './recuperacao-senha.modelo';
export * from './registro-concluido.modelo';
export * from './registro-falhou.modelo';

/**
 * O único lugar que liga cada tipo de evento ao seu modelo (OCP).
 * Tipo novo: crie o modelo, acrescente aqui e em TIPOS_NOTIFICACAO (libs/infra).
 * O caso de uso e o consumidor não mudam.
 */
export function criarCatalogoModelos(config: { webUrl: string }): CatalogoModelosEmail {
  return new Map<TipoNotificacao, ModeloEmail>([
    ['REGISTRO_CONCLUIDO', new RegistroConcluidoModelo(config.webUrl)],
    ['REGISTRO_FALHOU', new RegistroFalhouModelo()],
    ['RECUPERACAO_SENHA', new RecuperacaoSenhaModelo()],
  ]);
}
