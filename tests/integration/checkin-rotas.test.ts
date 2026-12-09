import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar, form } from '../helpers/app.ts';
import { prepararBanco } from '../helpers/banco.ts';
import { cancelarEventoNoBanco, novoIngresso } from '../helpers/checkin.ts';
import { novoEvento } from '../helpers/compra.ts';
import { EMAIL_A, EMAIL_B, EMAIL_P, SENHA } from '../helpers/eventos.ts';
import { apiComprar, apiGet, corpoCompra } from '../helpers/parceiros.ts';

let pool: Pool;
let app: FastifyInstance;
let a: string;
let b: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  a = await entrar(app, EMAIL_A, SENHA);
  b = await entrar(app, EMAIL_B, SENHA);
});
after(async () => { await app.close(); await pool.end(); });

const enviar = (e: string, codigo: string, cookie?: string) => {
  const f = form({ codigo });
  return app.inject({ method: 'POST', url: `/organizador/eventos/${e}/checkin`, payload: f.payload,
    headers: cookie ? { ...f.headers, cookie } : f.headers });
};
const mensagem = (html: string) => /<p class="checkin-resultado">([^<]*)<\/p>/.exec(html)?.[1] ?? null;

test('checkin rotas: dono vê o formulário e recebe a mensagem na página de gestão', async () => {
  const e = await novoEvento(pool);
  const g = await app.inject({ method: 'GET', url: `/organizador/eventos/${e}`, headers: { cookie: a } });
  assert.ok(g.body.includes('name="codigo"'));
  assert.equal(mensagem(g.body), null);
  const t = await novoIngresso(pool, e, 'confirmed');
  const r1 = await enviar(e, t.code, a);
  assert.equal(r1.statusCode, 200);
  assert.equal(mensagem(r1.body), 'Entrada liberada');
  assert.equal(mensagem((await enviar(e, t.code, a)).body), 'Ingresso já utilizado');
});

test('checkin rotas: evento cancelado mantém o campo e responde pela lista de R10', async () => {
  const e = await novoEvento(pool);
  const t = await novoIngresso(pool, e, 'pending');
  await cancelarEventoNoBanco(pool, e);
  const g = await app.inject({ method: 'GET', url: `/organizador/eventos/${e}`, headers: { cookie: a } });
  assert.ok(g.body.includes('name="codigo"'));
  assert.equal(mensagem((await enviar(e, t.code, a)).body), 'Evento cancelado');
  assert.equal(mensagem((await enviar(e, 'ZZZZZZZZ', a)).body), 'Ingresso inválido para este evento');
});

test('checkin rotas: XF-08 — outro organizador 404 sem efeito; participante 403; visitante 303', async () => {
  const e = await novoEvento(pool);
  const t = await novoIngresso(pool, e, 'confirmed');
  const g = await app.inject({ method: 'GET', url: `/organizador/eventos/${e}`, headers: { cookie: b } });
  assert.equal(g.statusCode, 404);
  assert.ok(!g.body.includes('name="codigo"'));
  const r = await enviar(e, t.code, b);
  assert.equal(r.statusCode, 404);
  assert.equal(mensagem(r.body), null);
  const { rows } = await pool.query<{ checked_in: boolean }>('SELECT checked_in FROM tickets WHERE id = $1', [t.id]);
  assert.equal(rows[0].checked_in, false);
  const p = await entrar(app, EMAIL_P, SENHA);
  assert.equal((await enviar(e, t.code, p)).statusCode, 403);
  assert.equal((await enviar(e, t.code)).statusCode, 303);
});

test('checkin rotas: XF-10 — ingresso da API: pendente não confirmado; confirmado libera, checkedIn true, status confirmed', async () => {
  const e = await novoEvento(pool, { capacity: 3 });
  const compra = (await apiComprar(app, e, corpoCompra())).json() as { ticketId: string; code: string };
  // o gateway não roda nestes testes: o ingresso segue pendente
  assert.equal(mensagem((await enviar(e, compra.code, a)).body), 'Ingresso não confirmado');
  await pool.query("UPDATE tickets SET status = 'confirmed' WHERE id = $1", [compra.ticketId]);
  assert.equal(mensagem((await enviar(e, compra.code, a)).body), 'Entrada liberada');
  const t = (await apiGet(app, `/api/partner/tickets/${compra.ticketId}`)).json() as Record<string, unknown>;
  assert.equal(t.status, 'confirmed');
  assert.equal(t.checkedIn, true);
  const outro = await novoEvento(pool);
  assert.equal(mensagem((await enviar(outro, compra.code, a)).body), 'Ingresso inválido para este evento');
});
