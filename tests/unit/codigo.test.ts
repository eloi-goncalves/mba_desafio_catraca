import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALFABETO_CODIGO, novoCodigo } from '../../src/compra/codigo.ts';
import { rotuloIngresso } from '../../src/compra/tipos.ts';

test('compra: código de ingresso com 8 caracteres, sem Z nem ambíguos (10 000 amostras)', () => {
  assert.equal(ALFABETO_CODIGO.length, 30);
  for (let i = 0; i < 10_000; i++) {
    const c = novoCodigo();
    assert.match(c, /^[A-HJKMNP-Y2-9]{8}$/);
    assert.doesNotMatch(c, /[ZILO01]/);
  }
});

test('compra: rótulos dos 5 status do ingresso', () => {
  assert.deepEqual(
    (['pending', 'confirmed', 'declined', 'cancelled', 'refunded'] as const).map(rotuloIngresso),
    ['pendente', 'confirmado', 'recusado', 'cancelado', 'estornado'],
  );
});
