import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { ocupadas, reservarIngresso } from '../../src/compra/reserva.ts';
import { ErroCompra } from '../../src/compra/tipos.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { contarIngressos, novoEvento } from '../helpers/compra.ts';

let pool: Pool;
before(async () => { pool = await prepararBanco(); await seed(pool); });
after(async () => { await pool.end(); });

const RODADAS = 5;
const SIMULTANEAS = 30;
const LOTACAO = 5;

// R07: a trava FOR UPDATE na linha do evento serializa as reservas; sem ela, várias transações
// veriam a mesma contagem e passariam da lotação.
test(`compra: concorrência — ${SIMULTANEAS} reservas simultâneas em lotação ${LOTACAO}, ${RODADAS} rodadas, nunca passam da lotação`, async () => {
  for (let r = 1; r <= RODADAS; r++) {
    const e = await novoEvento(pool, { capacity: LOTACAO });
    const resultados = await Promise.allSettled(
      Array.from({ length: SIMULTANEAS }, (_, i) =>
        reservarIngresso(pool, e, { userId: null, email: `rajada${r}.${i}@example.com` }, '4000000000000001')),
    );
    const ok = resultados.filter((x) => x.status === 'fulfilled').length;
    const esgotado = resultados.filter(
      (x) => x.status === 'rejected' && x.reason instanceof ErroCompra && x.reason.codigo === 'esgotado').length;
    assert.equal(ok, LOTACAO, `rodada ${r}: sucessos`);
    assert.equal(esgotado, SIMULTANEAS - LOTACAO, `rodada ${r}: esgotados`);
    assert.equal(await contarIngressos(pool, e), LOTACAO, `rodada ${r}: ingressos no banco`);
    assert.equal(await ocupadas(pool, e), LOTACAO, `rodada ${r}: ocupadas`);
  }
});
