import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt) as (senha: string, sal: Buffer, tamanho: number) => Promise<Buffer>;
const TAMANHO = 64;

/** `scrypt:<sal base64>:<hash base64>`; a senha nunca é guardada em claro. */
export async function gerarHash(senha: string): Promise<string> {
  const sal = randomBytes(16);
  const hash = await scryptAsync(senha, sal, TAMANHO);
  return `scrypt:${sal.toString('base64')}:${hash.toString('base64')}`;
}

export async function conferirSenha(senha: string, guardado: string): Promise<boolean> {
  const [tipo, salB64, hashB64] = guardado.split(':');
  if (tipo !== 'scrypt' || !salB64 || !hashB64) return false;
  const esperado = Buffer.from(hashB64, 'base64');
  if (esperado.length !== TAMANHO) return false;
  const obtido = await scryptAsync(senha, Buffer.from(salB64, 'base64'), TAMANHO);
  return timingSafeEqual(esperado, obtido);
}
