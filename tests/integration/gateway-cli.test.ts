import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { prepararBanco } from '../helpers/banco.ts';

const CLI = fileURLToPath(new URL('../../src/gateway/cli.ts', import.meta.url));
let pool: Pool;
let worker: { parar(): Promise<void> };

before(async () => {
  pool = await prepararBanco();
  // O worker "do app" é este; a ferramenta só grava e observa. A escala vem do ambiente dos gates (0.01).
  worker = iniciarGateway({ pool, log: { info: () => {}, error: () => {} }, intervaloMs: 10 });
});
after(async () => { await worker.parar(); await pool.end(); });

function cli(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [CLI, ...args], (erro, stdout, stderr) => {
      resolve({ code: erro ? Number((erro as { code?: number }).code ?? 1) : 0, stdout, stderr });
    });
  });
}

test('gateway: cli solicitar espera a entrega do worker e imprime o JSON da spec', async () => {
  const r = await cli('solicitar', '4000000000000001');
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(j), ['ticketId', 'final', 'resultado', 'atrasoMs', 'processado']);
  assert.match(j.ticketId, /^tkt_diag_[a-z0-9]{10}$/);
  assert.equal(j.final, '0001');
  assert.equal(j.resultado, 'approved');
  assert.equal(j.processado, true);
  assert.equal(typeof j.atrasoMs, 'number');
});

test('gateway: cli --nao-esperar volta sem resultado e consultar mostra a entrega depois', async () => {
  const r = await cli('solicitar', '4000000000000004', '--nao-esperar');
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j, { ticketId: j.ticketId, final: '0004', resultado: null, atrasoMs: null, processado: false });
  let c = JSON.parse((await cli('consultar', j.ticketId)).stdout);
  for (let i = 0; i < 50 && !c.processado; i++) {
    await new Promise((res) => setTimeout(res, 50));
    c = JSON.parse((await cli('consultar', j.ticketId)).stdout);
  }
  assert.equal(c.processado, true);
  assert.equal(c.resultado, 'declined');
  assert.ok(c.atrasoMs >= 300, `atrasoMs ${c.atrasoMs}`);
});

test('gateway: cli com cartão inválido sai com 2 e não grava; ticket inexistente sai com 1', async () => {
  const antes = (await pool.query('SELECT count(*)::int AS n FROM payment_requests')).rows[0].n;
  for (const c of ['123', '400000000000001', '40000000000000011', '400000000000000a']) {
    const r = await cli('solicitar', c);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /cartao_invalido/);
  }
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM payment_requests')).rows[0].n, antes);
  assert.equal((await cli('consultar', 'tkt_diag_naoexiste0')).code, 1);
});
