import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, cadastrar, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { novoEvento } from '../helpers/compra.ts';
import { EMAIL_P, SENHA } from '../helpers/eventos.ts';
import { apiComprar, corpoCompra, vagasNaApi } from '../helpers/parceiros.ts';

let pool: Pool;
let app: FastifyInstance;
let p: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  p = await entrar(app, EMAIL_P, SENHA);
});
after(async () => { await app.close(); await pool.end(); });

const comprarVitrine = (cookie: string, e: string, cartao: string) =>
  app.inject({ method: 'POST', url: `/eventos/${e}/comprar`, ...form({ cartao }),
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie } });

test('parceiros: XF-07 — vitrine e API dividem a lotação', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  assert.equal((await comprarVitrine(p, e, '4000000000000003')).statusCode, 303);
  assert.equal(await vagasNaApi(app, e), 1);
  assert.equal((await apiComprar(app, e, corpoCompra('4000000000000003'))).statusCode, 202);
  assert.equal(await vagasNaApi(app, e), 0);
  const d = await app.inject({ method: 'GET', url: `/eventos/${e}`, headers: { cookie: p } });
  assert.ok(d.body.includes('Ingressos esgotados'));
  assert.equal((await comprarVitrine(p, e, '4000000000000001')).statusCode, 409);
  const r = await apiComprar(app, e, corpoCompra());
  assert.equal(r.statusCode, 409);
  assert.deepEqual(r.json(), { error: 'sold_out' });
});

test('parceiros: compra da API não aparece em "Meus ingressos", nem de conta com o mesmo e-mail', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  const email = `parceiro.${unico()}@example.com`;
  const { code } = (await apiComprar(app, e, corpoCompra('4000000000000001', email))).json() as { code: string };
  const novo = await cadastrar(app, 'Novo', email, 'segredo123');
  for (const cookie of [novo, p]) {
    const m = await app.inject({ method: 'GET', url: '/meus-ingressos', headers: { cookie } });
    assert.equal(m.statusCode, 200);
    assert.ok(!m.body.includes(code));
  }
});
