import assert from 'node:assert/strict';
import { test } from 'node:test';
import { conferirSenha, gerarHash } from '../../src/contas/senha.ts';

test('contas: senha vira hash scrypt e é conferida', async () => {
  const hash = await gerarHash('segredo123');
  assert.ok(hash.startsWith('scrypt:'));
  assert.ok(!hash.includes('segredo123'));
  assert.notEqual(await gerarHash('segredo123'), hash, 'sal aleatório');
  assert.equal(await conferirSenha('segredo123', hash), true);
  assert.equal(await conferirSenha('errada', hash), false);
  assert.equal(await conferirSenha('segredo123', 'lixo'), false);
});
