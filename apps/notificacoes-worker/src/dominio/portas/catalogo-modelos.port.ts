import { ModeloEmail, TipoNotificacao } from '../modelos';

export const CATALOGO_MODELOS_EMAIL = Symbol('CATALOGO_MODELOS_EMAIL');

/** Mapa tipo → modelo. Tipo novo = modelo novo no mapa, sem mexer no caso de uso (OCP). */
export type CatalogoModelosEmail = ReadonlyMap<TipoNotificacao | string, ModeloEmail>;
