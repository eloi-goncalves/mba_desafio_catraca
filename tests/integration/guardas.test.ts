import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, cadastrar, entrar } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

const CAMINHOS = ['/organizador', '/organizador/eventos', '/organizador/xyz', '/organizador/eventos/evt_abc/editar?x=1'];

test('guardas: visitante em /organizador/** → 303 /entrar sem dados', async () => {
  for (const url of CAMINHOS) {
    for (const method of ['GET', 'POST'] as const) {
      const res = await app.inject({ method, url });
      assert.equal(res.statusCode, 303, `${method} ${url}`);
      assert.equal(res.headers.location, '/entrar');
      assert.doesNotMatch(res.body, /evt_/);
    }
  }
});

test('guardas: participante (seed ou cadastrado) em /organizador/** → 403 Acesso negado', async () => {
  const seedCookie = await entrar(app, 'participante@catraca.local', 'catraca123');
  const novoCookie = await cadastrar(app, 'Novo', `novo.${unico()}@example.com`, 'x123');
  for (const cookie of [seedCookie, novoCookie]) {
    for (const url of CAMINHOS) {
      const res = await app.inject({ method: 'GET', url, headers: { cookie } });
      assert.equal(res.statusCode, 403, url);
      assert.match(res.body, /Acesso negado/);
      assert.doesNotMatch(res.body, /evt_/);
    }
  }
});

test('guardas: organizador da seed acessa /organizador e /organizador/eventos', async () => {
  const cookie = await entrar(app, 'organizador.a@catraca.local', 'catraca123');
  const area = await app.inject({ method: 'GET', url: '/organizador', headers: { cookie } });
  assert.equal(area.statusCode, 200);
  assert.match(area.body, /Área do organizador/);
  assert.match(area.body, /href="\/organizador\/eventos"/);
  const eventos = await app.inject({ method: 'GET', url: '/organizador/eventos', headers: { cookie } });
  assert.equal(eventos.statusCode, 200);
  assert.match(eventos.body, /Meus eventos/);
});

test('guardas: caminhos parecidos fora da área não são guardados', async () => {
  const res = await app.inject({ method: 'GET', url: '/organizadores' });
  assert.equal(res.statusCode, 404);
});
