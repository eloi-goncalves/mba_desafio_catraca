import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { novoEvento } from '../helpers/compra.ts';
import { camposEvento, EMAIL_A, EMAIL_B, EMAIL_P, SENHA } from '../helpers/eventos.ts';

let pool: Pool;
let app: FastifyInstance;
let ca: string;
let cb: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  ca = await entrar(app, EMAIL_A, SENHA);
  cb = await entrar(app, EMAIL_B, SENHA);
});
after(async () => { await app.close(); await pool.end(); });

const post = (cookie: string, url: string, campos: Record<string, string> = {}) => {
  const f = form(campos);
  return app.inject({ method: 'POST', url, payload: f.payload, headers: { ...f.headers, cookie } });
};
const cancelar = (cookie: string, e: string) => post(cookie, `/organizador/eventos/${e}/cancelar`);
const gestao = (cookie: string, e: string) =>
  app.inject({ method: 'GET', url: `/organizador/eventos/${e}`, headers: { cookie } });
const linha = async (e: string) =>
  (await pool.query<{ name: string; status: string; capacity: number }>(
    'SELECT name, status, capacity FROM events WHERE id = $1', [e])).rows[0];

test('cancelamento: publicado oferece o botão; cancelar → 303 para a gestão', async () => {
  const e = await novoEvento(pool);
  assert.ok((await gestao(ca, e)).body.includes(`action="/organizador/eventos/${e}/cancelar"`));
  const r = await cancelar(ca, e);
  assert.equal(r.statusCode, 303);
  assert.equal(r.headers.location, `/organizador/eventos/${e}`);
  assert.equal((await linha(e)).status, 'cancelled');
});

test('cancelamento: gestão de cancelado sem editar/publicar/cancelar e com "Evento cancelado"', async () => {
  const e = await novoEvento(pool);
  assert.equal((await cancelar(ca, e)).statusCode, 303);
  const g = await gestao(ca, e);
  assert.equal(g.statusCode, 200);
  for (const acao of ['/editar"', '/publicar"', '/cancelar"']) assert.ok(!g.body.includes(acao), acao);
  assert.ok(g.body.includes('<p class="evento-cancelado">Evento cancelado</p>'));
});

test('cancelamento: editar, publicar e cancelar de novo → 409 sem efeito (R11)', async () => {
  const nome = `Cancelado ${unico()}`;
  const e = await novoEvento(pool, { nome, capacity: 5 });
  assert.equal((await cancelar(ca, e)).statusCode, 303);
  const ed = await post(ca, `/organizador/eventos/${e}/editar`, camposEvento(`Alterado ${unico()}`, { lotacao: '9' }));
  assert.equal(ed.statusCode, 409);
  assert.ok(ed.body.includes('Evento cancelado não pode ser alterado'));
  // Mesmo com dados inválidos, cancelado responde 409.
  assert.equal((await post(ca, `/organizador/eventos/${e}/editar`, camposEvento('', { lotacao: '0' }))).statusCode, 409);
  const pub = await post(ca, `/organizador/eventos/${e}/publicar`);
  assert.equal(pub.statusCode, 409);
  assert.ok(pub.body.includes('Evento cancelado não pode ser alterado'));
  assert.equal((await cancelar(ca, e)).statusCode, 409);
  assert.deepEqual({ ...(await linha(e)) }, { name: nome, status: 'cancelled', capacity: 5 });
});

test('cancelamento: rascunho não oferece cancelamento e POST → 409', async () => {
  const r = await novoEvento(pool, { rascunho: true });
  assert.ok(!(await gestao(ca, r)).body.includes('/cancelar"'));
  const res = await cancelar(ca, r);
  assert.equal(res.statusCode, 409);
  assert.ok(res.body.includes('Só evento publicado pode ser cancelado'));
  assert.equal((await linha(r)).status, 'draft');
});

test('cancelamento: outro organizador → 404 genérico, sem efeito; participante e visitante barrados (R13)', async () => {
  const e = await novoEvento(pool);
  const rb = await cancelar(cb, e);
  assert.equal(rb.statusCode, 404);
  assert.ok(rb.body.includes('Página não encontrada'));
  assert.equal((await cancelar(cb, 'evt_naoexiste')).statusCode, 404);
  const cp = await entrar(app, EMAIL_P, SENHA);
  assert.equal((await cancelar(cp, e)).statusCode, 403);
  const visitante = await app.inject({ method: 'POST', url: `/organizador/eventos/${e}/cancelar` });
  assert.equal(visitante.statusCode, 303);
  assert.equal(visitante.headers.location, '/entrar');
  assert.equal((await linha(e)).status, 'published');
});
