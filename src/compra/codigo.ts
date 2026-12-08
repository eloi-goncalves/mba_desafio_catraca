import { randomInt } from 'node:crypto';

/** Alfabeto do código do ingresso: sem `Z` e sem caracteres ambíguos (`I`, `L`, `O`, `0`, `1`). */
export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXY23456789';

/** Código de 8 caracteres do alfabeto, sorteado com `crypto.randomInt`. */
export function novoCodigo(): string {
  let c = '';
  for (let i = 0; i < 8; i++) c += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return c;
}
