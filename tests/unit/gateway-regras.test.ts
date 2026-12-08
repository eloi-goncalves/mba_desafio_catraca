import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decidirResposta, escalaDoAmbiente, validarCartao } from '../../src/gateway/regras.ts';

test('gateway: validarCartao aceita só string com exatamente 16 dígitos', () => {
  assert.equal(validarCartao('4000000000000001'), true);
  for (const invalido of ['123', '400000000000001', '40000000000000011', '400000000000000a', '', ' 4000000000000001',
    '4000 0000 0000 0001', 4000000000000001, null, undefined]) {
    assert.equal(validarCartao(invalido), false, `deveria rejeitar ${String(invalido)}`);
  }
});

const CASOS = [
  { cartao: '4000000000000001', resultado: 'approved', min: 2000, max: 3500 },
  { cartao: '4000000000000002', resultado: 'declined', min: 2000, max: 3500 },
  { cartao: '4000000000000003', resultado: 'approved', min: 30000, max: 37000 },
  { cartao: '4000000000000004', resultado: 'declined', min: 30000, max: 37000 },
  { cartao: '4000000000000005', resultado: 'declined', min: 2000, max: 3500 },
  { cartao: '4000000000009999', resultado: 'declined', min: 2000, max: 3500 },
] as const;

for (const c of CASOS) {
  test(`gateway: final ${c.cartao.slice(-4)} no modo padrão (escala 1) → ${c.resultado} em ${c.min}–${c.max} ms`, () => {
    const atrasos: number[] = [];
    for (let i = 0; i < 1000; i++) {
      const r = decidirResposta(c.cartao, 1);
      assert.equal(r.resultado, c.resultado);
      assert.ok(r.atrasoMs >= c.min && r.atrasoMs <= c.max, `atraso ${r.atrasoMs} fora de ${c.min}..${c.max}`);
      atrasos.push(r.atrasoMs);
    }
    // extremos do sorteio também ficam dentro
    assert.equal(decidirResposta(c.cartao, 1, () => 0).atrasoMs, c.min);
    assert.ok(decidirResposta(c.cartao, 1, () => 0.999999).atrasoMs <= c.max);
    assert.ok(new Set(atrasos).size > 100, 'o atraso é sorteado');
  });
}

test('gateway: a escala multiplica o atraso e não muda o resultado', () => {
  const meio = () => 0.5;
  assert.deepEqual(decidirResposta('4000000000000001', 0.01, meio), { resultado: 'approved', atrasoMs: 28 });
  assert.deepEqual(decidirResposta('4000000000000004', 0.01, meio), { resultado: 'declined', atrasoMs: 335 });
  assert.deepEqual(decidirResposta('4000000000000001', 1, meio), { resultado: 'approved', atrasoMs: 2750 });
});

test('gateway: escalaDoAmbiente — ausente = 1; inválida lança erro', () => {
  assert.equal(escalaDoAmbiente({}), 1);
  assert.equal(escalaDoAmbiente({ GATEWAY_DELAY_SCALE: '0.01' }), 0.01);
  for (const v of ['0', '-1', 'abc', '', 'Infinity']) {
    assert.throws(() => escalaDoAmbiente({ GATEWAY_DELAY_SCALE: v }), /GATEWAY_DELAY_SCALE/, `valor ${v}`);
  }
});
