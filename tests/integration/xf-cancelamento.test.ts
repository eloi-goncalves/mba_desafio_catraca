import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, cadastrar, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { ate, novoEvento } from '../helpers/compra.ts';
import { camposEvento, EMAIL_A, SENHA } from '../helpers/eventos.ts';
import { apiComprar, apiGet, corpoCompra, vagasNaApi } from '../helpers/parceiros.ts';

// Ponta a ponta (escala 0.01): XF-14 (F02), XF-16 (F04), XF-17 (F05). XF-18 (F06) e XF-19 (F07)
// entram quando check-in e painel estiverem na main.
let pool: Pool;
let app: FastifyInstance;
let worker: { parar(): Promise<void> };
let ca: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  worker = iniciarGateway({ pool, log: { info: () => undefined, error: () => undefined }, escala: 0.01, intervaloMs: 10 });
  ca = await entrar(app, EMAIL_A, SENHA);
});
after(async () => { await worker.parar(); await app.close(); await pool.end(); });

const postOrg = (url: string, campos: Record<string, string> = {}) => {
  const f = form(campos);
  return app.inject({ method: 'POST', url, payload: f.payload, headers: { ...f.headers, cookie: ca } });
};
const cancelar = (e: string) => postOrg(`/organizador/eventos/${e}/cancelar`);
const comprarVitrine = (cookie: string, e: string, cartao: string) => {
  const f = form({ cartao });
  return app.inject({ method: 'POST', url: `/eventos/${e}/comprar`, payload: f.payload, headers: { ...f.headers, cookie } });
};
const statusApi = async (t: string) =>
  ((await apiGet(app, `/api/partner/tickets/${t}`)).json() as { status: string }).status;
const rotulos = async (cookie: string, e: string) =>
  (await app.inject({ method: 'GET', url: '/meus-ingressos', headers: { cookie } })).body
    .split('\n').filter((l) => l.includes(`data-evento="${e}"`))
    .map((l) => l.replace(/.*<td class="status">([^<]*)<.*/, '$1')).sort();
const processado = async (t: string) =>
  (await pool.query('SELECT processed_at FROM payment_requests WHERE ticket_id = $1', [t])).rows[0]?.processed_at != null;

test('cancelamento: XF-14 — sai da vitrine (lista e detalhe); edição e publicação recusadas sem efeito', async () => {
  const nome = `XF14 ${unico()}`;
  const e = await novoEvento(pool, { nome });
  assert.ok((await app.inject({ method: 'GET', url: '/' })).body.includes(nome));
  assert.equal((await cancelar(e)).statusCode, 303);
  assert.ok(!(await app.inject({ method: 'GET', url: '/' })).body.includes(nome));
  assert.equal((await app.inject({ method: 'GET', url: `/eventos/${e}` })).statusCode, 404);
  assert.equal((await postOrg(`/organizador/eventos/${e}/editar`, camposEvento(`Outro ${unico()}`))).statusCode, 409);
  assert.equal((await postOrg(`/organizador/eventos/${e}/publicar`)).statusCode, 409);
  const { rows } = await pool.query('SELECT name, status FROM events WHERE id = $1', [e]);
  assert.deepEqual({ ...rows[0] }, { name: nome, status: 'cancelled' });
});

test('cancelamento: XF-16 — "Meus ingressos" mostra estornado e cancelado; vitrine não vende', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const p = await cadastrar(app, 'Comprador F08', `f08.${unico()}@example.com`, 'senha123');
  assert.equal((await comprarVitrine(p, e, '4000000000000001')).statusCode, 303);
  await ate(async () => (await rotulos(p, e)).includes('confirmado'));
  assert.equal((await comprarVitrine(p, e, '4000000000000003')).statusCode, 303);
  assert.deepEqual(await rotulos(p, e), ['confirmado', 'pendente']);
  assert.equal((await cancelar(e)).statusCode, 303);
  assert.deepEqual(await rotulos(p, e), ['cancelado', 'estornado']);
  assert.equal((await comprarVitrine(p, e, '4000000000000001')).statusCode, 404);
});

test('cancelamento: XF-17 — some da listagem da API; compra 404 event_not_available; consulta refunded/cancelled', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const r6 = await apiComprar(app, e, corpoCompra('4000000000000001', `xf17.${unico()}@example.com`));
  assert.equal(r6.statusCode, 202);
  const t6 = (r6.json() as { ticketId: string }).ticketId;
  await ate(async () => (await statusApi(t6)) === 'confirmed');
  const r5 = await apiComprar(app, e, corpoCompra('4000000000000003', `xf17.${unico()}@example.com`));
  assert.equal(r5.statusCode, 202);
  const t5 = (r5.json() as { ticketId: string }).ticketId;
  assert.equal(await statusApi(t6), 'confirmed');
  assert.equal(await statusApi(t5), 'pending');
  assert.equal(await vagasNaApi(app, e), 3);

  assert.equal((await cancelar(e)).statusCode, 303);
  assert.equal(await statusApi(t6), 'refunded');
  assert.equal(await statusApi(t5), 'cancelled');
  assert.equal(await vagasNaApi(app, e), null, 'fora da listagem');
  const compra = await apiComprar(app, e, corpoCompra());
  assert.equal(compra.statusCode, 404);
  assert.deepEqual(compra.json(), { error: 'event_not_available' });
  // A resposta tardia de 0003 (≈ 300–370 ms) chega e não muda nada.
  await ate(() => processado(t5));
  assert.equal(await statusApi(t5), 'cancelled');
  assert.equal(await statusApi(t6), 'refunded');
});
