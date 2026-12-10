import { Destinatario, EventoNotificacao, EventoNotificacaoInvalido } from '../../dominio';

/** Peças comuns dos modelos: lidas de `dados`, escape de HTML e a moldura do e-mail. */

export function textoObrigatorio(evento: EventoNotificacao, campo: string): string {
  const valor = evento.dados?.[campo];
  if (typeof valor !== 'string' || !valor.trim()) {
    throw new EventoNotificacaoInvalido(`Evento ${evento.tipo} sem o campo dados.${campo}`);
  }
  return valor.trim();
}

export function textoOpcional(evento: EventoNotificacao, campo: string): string | undefined {
  const valor = evento.dados?.[campo];
  return typeof valor === 'string' && valor.trim() ? valor.trim() : undefined;
}

/** URL, título e motivo vêm do usuário ou de outro serviço: nunca entram no HTML sem escape. */
export function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** "12/11/2026, 10:01:11 (horário de Brasília)". Data inválida aparece como veio. */
export function dataHoraBrasilia(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  const formatada = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(data);
  return `${formatada} (horário de Brasília)`;
}

export function saudacao(destinatario: Destinatario): string {
  return destinatario.nome ? `Olá, ${destinatario.nome},` : 'Olá,';
}

export function resumir(texto: string, limite = 200): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  return limpo.length <= limite ? limpo : `${limpo.slice(0, limite - 1).trimEnd()}…`;
}

/** HTML simples: um parágrafo por linha de conteúdo e a assinatura do Veridit. */
export function htmlSimples(paragrafos: string[]): string {
  const corpo = paragrafos.map((p) => `<p>${p}</p>`).join('\n    ');
  return `<!doctype html>
<html lang="pt-BR">
  <body style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5;">
    ${corpo}
    <p style="color: #6b7280; font-size: 12px;">Veridit — registro de conteúdo digital com valor de prova. Este é um e-mail automático; não responda.</p>
  </body>
</html>`;
}

export function textoSimples(linhas: string[]): string {
  return `${linhas.join('\n')}\n\n--\nVeridit — registro de conteúdo digital com valor de prova.\nEste é um e-mail automático; não responda.\n`;
}
