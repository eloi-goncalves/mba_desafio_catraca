import { randomInt } from 'node:crypto';

const ALFABETO = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** ID de domínio: `<prefixo>_` + 10 caracteres de [a-z0-9] (ex.: `usr_k3j9a0b1c2`). */
export function novoId(prefixo: string): string {
  let sufixo = '';
  for (let i = 0; i < 10; i++) sufixo += ALFABETO[randomInt(ALFABETO.length)];
  return `${prefixo}_${sufixo}`;
}
