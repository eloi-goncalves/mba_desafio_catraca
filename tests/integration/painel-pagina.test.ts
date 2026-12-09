import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { novoId } from '../../src/ids.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { novoEvento } from '../helpers/compra.ts';
import { EMAIL_A, EMAIL_B, EMAIL_P, SENHA } from '../helpers/eventos.ts';

let pool: Pool;
let app: FastifyInstance;
let a: string;
let b: string;
let p: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  a = await entrar(app, EMAIL_A, SENHA);
  b = await entrar(app, EMAIL_B, SENHA);
  p = await entrar(app, EMAIL_P, SENHA);
});
after(async () => { await app.close(); await pool.end(); });

const gestao = (e: string, cookie?: string) =>
  app.inject({ method: 'GET', url: `/organizador/eventos/${e}`, headers: cookie ? { cookie } : {} });
const valor = (html: string, chave: string) => new RegExp(`data-painel="${chave}">([^<]*)<`).exec(html)?.[1];

test('painel: dono vê os seis rótulos e valores na página de gestão', async () => {
  const e = await novoEvento(pool, { capacity: 5, priceCents: 15000 });
  const sufixo = unico().toUpperCase().replace(/[^A-HJKMNP-Y2-9]/g, 'K');
  const cod = (i: number) => `${('KKKKKKK' + sufixo).slice(-7)}${i}`;
  await pool.query(
    `INSERT INTO tickets (id, event_id, buyer_email, code, status, price_cents, checked_in) VALUES
       ($1, $3, 'x@example.com', $4, 'confirmed', 15000, true),
       ($2, $3, 'y@example.com', $5, 'pending', 15000, false)`,
    [novoId('tkt'), novoId('tkt'), e, cod(2), cod(3)],
  );
  const res = await gestao(e, a);
  assert.equal(res.statusCode, 200);
  for (const r of ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados'])
    assert.ok(res.body.includes(`<dt>${r}</dt>`), r);
  assert.equal(valor(res.body, 'confirmados'), '1');
  assert.equal(valor(res.body, 'pendentes'), '1');
  assert.equal(valor(res.body, 'checkins'), '1');
  assert.equal(valor(res.body, 'vagas'), '3');
  assert.equal(valor(res.body, 'receita'), 'R$ 150,00');
  assert.equal(valor(res.body, 'estornados'), '0');
});

test('painel: outro organizador, participante e visitante não veem números', async () => {
  const nome = `Segredo ${unico()}`;
  const e = await novoEvento(pool, { nome });
  const rb = await gestao(e, b);
  assert.equal(rb.statusCode, 404);
  assert.ok(!rb.body.includes('data-painel') && !rb.body.includes(nome));
  const rp = await gestao(e, p);
  assert.equal(rp.statusCode, 403);
  assert.ok(!rp.body.includes('data-painel') && !rp.body.includes(nome));
  assert.equal((await gestao(e)).statusCode, 303);
});
