import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, cadastrar, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { esperar, novoEvento } from '../helpers/compra.ts';
import { camposEvento, EMAIL_A, EMAIL_P, SENHA } from '../helpers/eventos.ts';

// Ponta a ponta pela interface (escala 0.01): XF-03 (F01), XF-04 (F02), XF-05 (F03).
let pool: Pool;
let app: FastifyInstance;
let worker: { parar(): Promise<void> };
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool); // registra a aplicação da resposta do gateway
  worker = iniciarGateway({ pool, log: { info: () => undefined, error: () => undefined }, escala: 0.01, intervaloMs: 10 });
});
after(async () => { await worker.parar(); await app.close(); await pool.end(); });

const comprar = (cookie: string, e: string, cartao: string) => {
  const f = form({ cartao });
  return app.inject({ method: 'POST', url: `/eventos/${e}/comprar`, payload: f.payload, headers: { ...f.headers, cookie } });
};
const linha = async (cookie: string, e: string) =>
  (await app.inject({ method: 'GET', url: '/meus-ingressos', headers: { cookie } })).body
    .split('\n').find((l) => l.includes(`data-evento="${e}"`)) ?? '';
const status = async (cookie: string, e: string) => (await linha(cookie, e)).replace(/.*<td class="status">([^<]*)<.*/, '$1');
async function statusApos(cookie: string, e: string, esperado: string): Promise<string> {
  const limite = Date.now() + 5000;
  let s = await status(cookie, e);
  while (s !== esperado && Date.now() < limite) { await esperar(20); s = await status(cookie, e); }
  return s;
}

test('compra: XF-03/XF-05 — cadastrado compra com 0001, pendente → confirmado; seed não vê', async () => {
  const nome = `XF Show ${unico()}`;
  const e = await novoEvento(pool, { nome });
  const novo = await cadastrar(app, 'Comprador XF', `xf.${unico()}@example.com`, 'senha123');
  const r = await comprar(novo, e, '4000000000000001');
  assert.equal(r.statusCode, 303);
  assert.equal(await status(novo, e), 'pendente');
  assert.equal(await statusApos(novo, e, 'confirmado'), 'confirmado');
  const l = await linha(novo, e);
  assert.ok(l.includes(`<td class="evento">${nome}</td>`));
  const codigo = l.replace(/.*<td class="codigo">([^<]*)<.*/, '$1');
  assert.match(codigo, /^[A-HJKMNP-Y2-9]{8}$/);
  const seed = await entrar(app, EMAIL_P, SENHA);
  const corpoSeed = (await app.inject({ method: 'GET', url: '/meus-ingressos', headers: { cookie: seed } })).body;
  assert.ok(!corpoSeed.includes(codigo));
});

test('compra: XF-05 — 0002 fica recusado e a vaga volta na vitrine', async () => {
  const e = await novoEvento(pool, { capacity: 1 });
  const p = await entrar(app, EMAIL_P, SENHA);
  assert.equal((await comprar(p, e, '4000000000000002')).statusCode, 303);
  assert.ok((await app.inject({ method: 'GET', url: `/eventos/${e}` })).body.includes('Ingressos esgotados'));
  assert.equal(await statusApos(p, e, 'recusado'), 'recusado');
  const d = (await app.inject({ method: 'GET', url: `/eventos/${e}` })).body;
  assert.ok(d.includes('name="cartao"') && d.includes('<span data-vagas>1</span>'));
});

test('compra: XF-04 — rascunho 404; lotação < ocupadas rejeitada; preço novo só nas compras seguintes', async () => {
  const a = await entrar(app, EMAIL_A, SENHA);
  const p = await entrar(app, EMAIL_P, SENHA);
  const r = await novoEvento(pool, { rascunho: true });
  assert.equal((await app.inject({ method: 'GET', url: `/eventos/${r}` })).statusCode, 404);
  assert.equal((await comprar(p, r, '4000000000000001')).statusCode, 404);
  const e = await novoEvento(pool, { capacity: 3, priceCents: 10000 });
  await comprar(p, e, '4000000000000003');
  await comprar(p, e, '4000000000000003');
  const editar = (lotacao: string, preco: string) => {
    const f = form(camposEvento('XF Editado', { lotacao, preco }));
    return app.inject({ method: 'POST', url: `/organizador/eventos/${e}/editar`, payload: f.payload, headers: { ...f.headers, cookie: a } });
  };
  assert.equal((await editar('1', '100,00')).statusCode, 422);
  assert.equal((await editar('4', '150,00')).statusCode, 303);
  await comprar(p, e, '4000000000000003');
  const { rows } = await pool.query<{ price_cents: number }>('SELECT price_cents FROM tickets WHERE event_id = $1 ORDER BY created_at', [e]);
  assert.deepEqual(rows.map((x) => x.price_cents), [10000, 10000, 15000]);
});
