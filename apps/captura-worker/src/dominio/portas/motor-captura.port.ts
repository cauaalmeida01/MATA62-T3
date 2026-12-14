import { ModoCaptura, ResultadoCaptura } from '../modelos';

export const MOTOR_CAPTURA = Symbol('MOTOR_CAPTURA');
export const MOTORES_CAPTURA = Symbol('MOTORES_CAPTURA');

export type MapaMotoresCaptura = Record<ModoCaptura, IMotorCaptura>;

export interface OpcoesCaptura {
  url: string;
  modo: ModoCaptura;
  solicitacaoId: string;
}

export interface IMotorCaptura {
  capturar(opcoes: OpcoesCaptura): Promise<ResultadoCaptura>;
}
