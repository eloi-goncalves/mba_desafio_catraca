import assert from 'node:assert/strict';
import { test } from 'node:test';
import { novoId } from '../../src/ids.ts';

test('ids: novoId gera prefixo + 10 caracteres [a-z0-9]', () => {
  const ids = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const id = novoId('usr');
    assert.match(id, /^usr_[a-z0-9]{10}$/);
    ids.add(id);
  }
  assert.equal(ids.size, 200);
});
