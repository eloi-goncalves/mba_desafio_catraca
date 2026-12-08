import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { criarEvento, publicarEvento } from '../../src/eventos/repo.ts';
import { converterInicio } from '../../src/eventos/validacao.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { EMAIL_A, idDoUsuario } from '../helpers/eventos.ts';

let pool: Pool;
let app: FastifyInstance;
let a: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  a = await idDoUsuario(pool, EMAIL_A);
});
after(async () => { await app.close(); await pool.end(); });

async function novo(nome: string): Promise<string> {
  const e = await criarEvento(pool, a, {
    name: nome, startsAt: converterInicio('2030-03-15T20:00')!, venue: 'Bar da Vitrine', capacity: 2, priceCents: 10000,
  });
  return e.id;
}

test('vitrine: rascunho fora da lista e detalhe 404', async () => {
  const nome = `Rascunho ${unico()}`;
  const id = await novo(nome);
  const home = await app.inject({ method: 'GET', url: '/' });
  assert.equal(home.statusCode, 200);
  assert.match(home.body, /Eventos à venda/);
  assert.ok(!home.body.includes(nome));
  const det = await app.inject({ method: 'GET', url: `/eventos/${id}` });
  assert.equal(det.statusCode, 404);
  assert.match(det.body, /Página não encontrada/);
  assert.ok(!det.body.includes(nome));
});

test('vitrine: publicado na lista com nome, data, local e preço; detalhe 200', async () => {
  const nome = `Publicado ${unico()}`;
  const id = await novo(nome);
  assert.equal(await publicarEvento(pool, id, a), 'ok');
  const home = await app.inject({ method: 'GET', url: '/' });
  const linha = home.body.split('\n').find((l) => l.includes(`data-id="${id}"`));
  assert.ok(linha && linha.includes(nome) && linha.includes(`href="/eventos/${id}"`), 'id e nome na mesma linha');
  const i = home.body.indexOf(`data-id="${id}"`);
  const bloco = home.body.slice(i, home.body.indexOf('</li>', i));
  for (const s of ['15/03/2030 20:00', 'Bar da Vitrine', 'R$ 100,00']) assert.ok(bloco.includes(s), s);
  const det = await app.inject({ method: 'GET', url: `/eventos/${id}` });
  assert.equal(det.statusCode, 200);
  for (const s of [`<h1>${nome}</h1>`, '15/03/2030 20:00', 'Bar da Vitrine', 'R$ 100,00', '<section id="compra"></section>']) {
    assert.ok(det.body.includes(s), s);
  }
});

test('vitrine: cancelado fora da lista e detalhe 404', async () => {
  const nome = `Cancelado ${unico()}`;
  const id = await novo(nome);
  await publicarEvento(pool, id, a);
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [id]);
  const home = await app.inject({ method: 'GET', url: '/' });
  assert.ok(!home.body.includes(nome));
  const det = await app.inject({ method: 'GET', url: `/eventos/${id}` });
  assert.equal(det.statusCode, 404);
  assert.equal((await app.inject({ method: 'GET', url: '/eventos/evt_naoexiste' })).statusCode, 404);
});
