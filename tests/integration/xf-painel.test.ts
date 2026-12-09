import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { novoId } from '../../src/ids.ts';
import { iniciarGateway } from '../../src/gateway/worker.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { ate, novoEvento } from '../helpers/compra.ts';
import { camposEvento, EMAIL_A, EMAIL_P, SENHA } from '../helpers/eventos.ts';
import { apiComprar, corpoCompra, vagasNaApi } from '../helpers/parceiros.ts';

// XF-12 (F07 <- F04) e XF-13 (F07 <- F05), com o gateway acelerado (escala 0.01).
let pool: Pool;
let app: FastifyInstance;
let worker: { parar(): Promise<void> };
let a: string;
let p: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  worker = iniciarGateway({ pool, log: { info: () => undefined, error: () => undefined }, escala: 0.01, intervaloMs: 10 });
  a = await entrar(app, EMAIL_A, SENHA);
  p = await entrar(app, EMAIL_P, SENHA);
});
after(async () => { await worker.parar(); await app.close(); await pool.end(); });

async function painel(e: string): Promise<Record<string, string>> {
  const res = await app.inject({ method: 'GET', url: `/organizador/eventos/${e}`, headers: { cookie: a } });
  assert.equal(res.statusCode, 200);
  const out: Record<string, string> = {};
  for (const m of res.body.matchAll(/data-painel="([a-z]+)">([^<]*)</g)) out[m[1]] = m[2];
  return out;
}
/** Pendente determinístico: o gateway acelerado resolveria uma compra 0003 em ~0,3 s. */
async function pendenteNoBanco(e: string, priceCents: number): Promise<void> {
  const cod = ('KKKKKKKK' + unico().toUpperCase().replace(/[^A-HJKMNP-Y2-9]/g, 'K')).slice(-8);
  await pool.query(
    "INSERT INTO tickets (id, event_id, buyer_email, code, status, price_cents) VALUES ($1, $2, 'pendente@example.com', $3, 'pending', $4)",
    [novoId('tkt'), e, cod, priceCents],
  );
}
const comprarVitrine = (e: string, cartao: string) => {
  const f = form({ cartao });
  return app.inject({ method: 'POST', url: `/eventos/${e}/comprar`, payload: f.payload, headers: { ...f.headers, cookie: p } });
};

test('painel: XF-12 — vitrine, preço vigente em cada compra, pendente e vagas', async () => {
  const e = await novoEvento(pool, { capacity: 5, priceCents: 10000 });
  assert.equal((await comprarVitrine(e, '4000000000000001')).statusCode, 303);
  await ate(async () => (await painel(e)).confirmados === '1');
  const ed = form(camposEvento('Evento XF painel', { lotacao: '5', preco: '150,00' }));
  const r = await app.inject({ method: 'POST', url: `/organizador/eventos/${e}/editar`, payload: ed.payload, headers: { ...ed.headers, cookie: a } });
  assert.equal(r.statusCode, 303);
  assert.equal((await comprarVitrine(e, '4000000000000001')).statusCode, 303);
  await ate(async () => (await painel(e)).confirmados === '2');
  await pendenteNoBanco(e, 15000);
  const x = await painel(e);
  assert.equal(x.confirmados, '2');
  assert.equal(x.pendentes, '1');
  assert.equal(x.checkins, '0');
  assert.equal(x.vagas, '2');
  assert.equal(x.receita, 'R$ 250,00');
  assert.equal(x.estornados, '0');
});

test('painel: XF-13 — compras pela API contam e "Vagas disponíveis" = availableSeats', async () => {
  const e = await novoEvento(pool, { capacity: 3, priceCents: 2000 });
  assert.equal((await apiComprar(app, e, corpoCompra('4000000000000001'))).statusCode, 202);
  await ate(async () => (await painel(e)).confirmados === '1');
  await pendenteNoBanco(e, 2000);
  const x = await painel(e);
  assert.equal(x.confirmados, '1');
  assert.equal(x.pendentes, '1');
  assert.equal(x.vagas, '1');
  assert.equal(x.receita, 'R$ 20,00');
  assert.equal(await vagasNaApi(app, e), 1);
});
