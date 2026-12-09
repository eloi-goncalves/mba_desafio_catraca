import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, cadastrar, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { liberarResposta, respostaEntregue, segurarResposta } from '../helpers/cancelamento.ts';
import { ate, novoEvento } from '../helpers/compra.ts';
import { camposEvento, EMAIL_A, SENHA } from '../helpers/eventos.ts';
import { apiComprar, apiGet, corpoCompra, vagasNaApi } from '../helpers/parceiros.ts';

// Ponta a ponta (escala 0.01): XF-14 (F02), XF-16 (F04), XF-17 (F05), XF-18 (F06), XF-19 (F07).
// Pendentes são mantidos pendentes adiando a resposta do gateway (segurarResposta), sem depender do relógio.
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

const ESPERA = 10000;
const postOrg = (url: string, campos: Record<string, string> = {}) => {
  const f = form(campos);
  return app.inject({ method: 'POST', url, payload: f.payload, headers: { ...f.headers, cookie: ca } });
};
const cancelar = (e: string) => postOrg(`/organizador/eventos/${e}/cancelar`);
const checkin = async (e: string, codigo: string) => {
  const res = await postOrg(`/organizador/eventos/${e}/checkin`, { codigo });
  assert.equal(res.statusCode, 200);
  return /<p class="checkin-resultado">([^<]*)</.exec(res.body)?.[1] ?? '';
};
async function painel(e: string): Promise<Record<string, string>> {
  const res = await app.inject({ method: 'GET', url: `/organizador/eventos/${e}`, headers: { cookie: ca } });
  assert.equal(res.statusCode, 200);
  const out: Record<string, string> = {};
  for (const m of res.body.matchAll(/data-painel="([a-z]+)">([^<]*)</g)) out[m[1]] = m[2];
  return out;
}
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
/** Compra pela API; com `segurar`, a resposta do gateway fica adiada e o ingresso, pendente. */
async function comprarApi(e: string, cartao: string, segurar = false): Promise<{ id: string; code: string }> {
  const r = await apiComprar(app, e, corpoCompra(cartao, `xf.${unico()}@example.com`));
  assert.equal(r.statusCode, 202);
  const { ticketId, code } = r.json() as { ticketId: string; code: string };
  if (segurar) await segurarResposta(pool, ticketId);
  return { id: ticketId, code };
}
async function confirmadoPelaApi(e: string): Promise<{ id: string; code: string }> {
  const t = await comprarApi(e, '4000000000000001');
  await ate(async () => (await statusApi(t.id)) === 'confirmed', ESPERA);
  assert.equal(await statusApi(t.id), 'confirmed');
  return t;
}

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
  await ate(async () => (await rotulos(p, e)).includes('confirmado'), ESPERA);
  assert.equal((await comprarVitrine(p, e, '4000000000000003')).statusCode, 303);
  const { rows } = await pool.query<{ id: string }>(
    "SELECT id FROM tickets WHERE event_id = $1 AND status = 'pending'", [e]);
  assert.equal(rows.length, 1);
  await segurarResposta(pool, rows[0].id);
  assert.deepEqual(await rotulos(p, e), ['confirmado', 'pendente']);
  assert.equal((await cancelar(e)).statusCode, 303);
  assert.deepEqual(await rotulos(p, e), ['cancelado', 'estornado']);
  assert.equal((await comprarVitrine(p, e, '4000000000000001')).statusCode, 404);
  await liberarResposta(pool, rows[0].id);
  await ate(() => respostaEntregue(pool, rows[0].id), ESPERA);
  assert.deepEqual(await rotulos(p, e), ['cancelado', 'estornado']);
});

test('cancelamento: XF-17 — some da listagem da API; compra 404 event_not_available; consulta refunded/cancelled', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const t6 = await confirmadoPelaApi(e);
  const t5 = await comprarApi(e, '4000000000000003', true);
  assert.equal(await statusApi(t5.id), 'pending');
  assert.equal(await vagasNaApi(app, e), 3);

  assert.equal((await cancelar(e)).statusCode, 303);
  assert.equal(await statusApi(t6.id), 'refunded');
  assert.equal(await statusApi(t5.id), 'cancelled');
  assert.equal(await vagasNaApi(app, e), null, 'fora da listagem');
  const compra = await apiComprar(app, e, corpoCompra());
  assert.equal(compra.statusCode, 404);
  assert.deepEqual(compra.json(), { error: 'event_not_available' });
  // A resposta tardia de 0003 chega depois e não muda nada.
  await liberarResposta(pool, t5.id);
  await ate(() => respostaEntregue(pool, t5.id), ESPERA);
  assert.ok(await respostaEntregue(pool, t5.id));
  assert.equal(await statusApi(t5.id), 'cancelled');
  assert.equal(await statusApi(t6.id), 'refunded');
});

test('cancelamento: XF-18 — check-in em evento cancelado responde "Evento cancelado"; código inexistente continua inválido', async () => {
  const e = await novoEvento(pool, { capacity: 5 });
  const conf = await confirmadoPelaApi(e);
  const pend = await comprarApi(e, '4000000000000003', true);
  assert.equal((await cancelar(e)).statusCode, 303);
  assert.equal(await checkin(e, conf.code), 'Evento cancelado', 'estornado do próprio evento');
  assert.equal(await checkin(e, pend.code), 'Evento cancelado', 'cancelado do próprio evento');
  assert.equal(await checkin(e, 'ZZZZZZZZ'), 'Ingresso inválido para este evento');
  const { rows } = await pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND checked_in', [e]);
  assert.equal(rows[0].n, 0, 'nenhuma entrada registrada');
});

test('cancelamento: XF-19 — painel do cancelado: tudo zerado e Estornados = confirmados antes', async () => {
  const e = await novoEvento(pool, { capacity: 5, priceCents: 5000 });
  const c1 = await confirmadoPelaApi(e);
  await confirmadoPelaApi(e);
  await comprarApi(e, '4000000000000003', true);
  assert.equal(await checkin(e, c1.code), 'Entrada liberada');
  assert.deepEqual(await painel(e), {
    confirmados: '2', pendentes: '1', checkins: '1', vagas: '2', receita: 'R$ 100,00', estornados: '0',
  });
  assert.equal((await cancelar(e)).statusCode, 303);
  assert.deepEqual(await painel(e), {
    confirmados: '0', pendentes: '0', checkins: '0', vagas: '0', receita: 'R$ 0,00', estornados: '2',
  });
});
