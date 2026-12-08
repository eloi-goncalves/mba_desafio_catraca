import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { comTransacao, type Pool } from '../../src/db.ts';
import { aoResponder, solicitarPagamento } from '../../src/gateway/gateway.ts';
import type { Resultado } from '../../src/gateway/regras.ts';
import { iniciarGateway, processarVencidas, type Log } from '../../src/gateway/worker.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';

let pool: Pool;
const recebidos: Array<{ ticketId: string; resultado: Resultado; quando: number }> = [];
const mensagens: string[] = [];
const log: Log = { info: (m) => { mensagens.push(m); }, error: (_o, m) => { mensagens.push(`ERRO ${m}`); } };
let desregistrar: () => void;

before(async () => {
  pool = await prepararBanco();
  desregistrar = aoResponder(async (ticketId, resultado) => { recebidos.push({ ticketId, resultado, quando: Date.now() }); });
});
after(async () => { desregistrar(); await pool.end(); });

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const de = (ticketId: string) => recebidos.filter((r) => r.ticketId === ticketId);

async function ate(cond: () => boolean, ms = 5000): Promise<void> {
  const limite = Date.now() + ms;
  while (!cond() && Date.now() < limite) await esperar(20);
}

async function solicitar(cartao: string, escala = 0.01): Promise<string> {
  const ticketId = `tkt_${unico()}`;
  await comTransacao(pool, (tx) => solicitarPagamento(ticketId, cartao, tx, escala));
  return ticketId;
}

test('gateway: worker (escala 0.01) entrega os 5 casos uma vez, com resultado e atraso proporcional', async () => {
  const w = iniciarGateway({ pool, log, escala: 0.01, intervaloMs: 10 });
  try {
    const casos = [
      { cartao: '4000000000000001', resultado: 'approved', min: 20, max: 35 },
      { cartao: '4000000000000002', resultado: 'declined', min: 20, max: 35 },
      { cartao: '4000000000000003', resultado: 'approved', min: 300, max: 370 },
      { cartao: '4000000000000004', resultado: 'declined', min: 300, max: 370 },
      { cartao: '4000000000000005', resultado: 'declined', min: 20, max: 35 },
    ];
    const ids = await Promise.all(casos.map((c) => solicitar(c.cartao)));
    await ate(() => ids.every((id) => de(id).length > 0));
    await esperar(200); // nenhuma entrega duplicada depois
    for (const [i, c] of casos.entries()) {
      assert.deepEqual(de(ids[i]).map((r) => r.resultado), [c.resultado], `final ${c.cartao.slice(-4)}`);
      const { rows } = await pool.query<{ previsto: number; real: number }>(
        `SELECT extract(epoch FROM respond_at - requested_at) * 1000 AS previsto,
                extract(epoch FROM processed_at - requested_at) * 1000 AS real
         FROM payment_requests WHERE ticket_id = $1`, [ids[i]]);
      const previsto = Number(rows[0].previsto);
      assert.ok(previsto >= c.min && previsto <= c.max + 1, `atraso previsto ${previsto} fora de ${c.min}..${c.max}`);
      assert.ok(Number(rows[0].real) >= previsto, 'não entrega antes do respond_at');
      assert.equal(mensagens.filter((m) => m.startsWith(`gateway resposta entregue ticket=${ids[i]} `)).length, 1);
    }
  } finally {
    await w.parar();
  }
  assert.ok(mensagens.includes('gateway simulado iniciado modo=acelerado escala=0.01 intervaloMs=10'));
});

test('gateway: dois processarVencidas concorrentes não duplicam a entrega', async () => {
  const ids = await Promise.all(Array.from({ length: 20 }, () => solicitar('4000000000000001')));
  await esperar(60);
  await Promise.all([processarVencidas(pool), processarVencidas(pool), processarVencidas(pool)]);
  await processarVencidas(pool);
  for (const id of ids) assert.equal(de(id).length, 1, `ticket ${id}`);
});

test('gateway: callback que falha é reprocessado no ciclo seguinte e entregue uma vez', async () => {
  const id = await solicitar('4000000000000002');
  let falhas = 0;
  const tirar = aoResponder(async (ticketId) => {
    if (ticketId === id && falhas === 0) { falhas += 1; throw new Error('falha simulada'); }
  });
  try {
    await esperar(60);
    await processarVencidas(pool, log);
    assert.equal(falhas, 1);
    const { rows } = await pool.query('SELECT processed_at FROM payment_requests WHERE ticket_id = $1', [id]);
    assert.equal(rows[0].processed_at, null, 'falha desfaz a marca');
    await processarVencidas(pool, log);
    await processarVencidas(pool, log);
    // o callback de teste do before() recebeu dentro do savepoint desfeito e depois de novo;
    // o que vale é a entrega confirmada: uma marca e uma linha de log
    const { rows: depois } = await pool.query('SELECT processed_at FROM payment_requests WHERE ticket_id = $1', [id]);
    assert.notEqual(depois[0].processed_at, null);
    assert.equal(mensagens.filter((m) => m.startsWith(`gateway resposta entregue ticket=${id} `)).length, 1);
  } finally {
    tirar();
  }
});

test('gateway: reinício — solicitação que vence com o worker parado é entregue uma vez pelo próximo', async () => {
  const a = iniciarGateway({ pool, log, escala: 0.01, intervaloMs: 10 });
  const id = await solicitar('4000000000000003'); // 300–370 ms
  await a.parar();
  await esperar(500);
  assert.equal(de(id).length, 0, 'nada entregue com o worker parado');
  const b = iniciarGateway({ pool, log, escala: 0.01, intervaloMs: 10 });
  try {
    await ate(() => de(id).length > 0);
    await esperar(100);
    assert.deepEqual(de(id).map((r) => r.resultado), ['approved']);
  } finally {
    await b.parar();
  }
});

test('gateway: modo padrão sem escala — final 0001 aprovado entre 2,0 e 3,5 s', async () => {
  const w = iniciarGateway({ pool, log, escala: 1, intervaloMs: 100 });
  try {
    const id = await solicitar('4000000000000001', 1);
    await ate(() => de(id).length > 0, 6000);
    const { rows } = await pool.query<{ real: number }>(
      'SELECT extract(epoch FROM processed_at - requested_at) * 1000 AS real FROM payment_requests WHERE ticket_id = $1', [id]);
    const real = Number(rows[0].real);
    assert.deepEqual(de(id).map((r) => r.resultado), ['approved']);
    assert.ok(real >= 2000 && real <= 3600, `atraso real ${real} ms`);
  } finally {
    await w.parar();
  }
});
