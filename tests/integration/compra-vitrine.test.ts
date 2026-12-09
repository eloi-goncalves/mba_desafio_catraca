import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, cadastrar, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { contarIngressos, novoEvento } from '../helpers/compra.ts';
import { EMAIL_A, EMAIL_P, SENHA } from '../helpers/eventos.ts';

let pool: Pool;
let app: FastifyInstance;
let p: string; // participante da seed
let a: string; // organizador A
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  app = await appDeTeste(pool);
  p = await entrar(app, EMAIL_P, SENHA);
  a = await entrar(app, EMAIL_A, SENHA);
});
after(async () => { await app.close(); await pool.end(); });

const comprar = (cookie: string | null, e: string, cartao: string) =>
  app.inject({ method: 'POST', url: `/eventos/${e}/comprar`, ...form({ cartao }), headers: {
    'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) } });
const detalhe = (e: string) => app.inject({ method: 'GET', url: `/eventos/${e}` });
const meus = (cookie: string) => app.inject({ method: 'GET', url: '/meus-ingressos', headers: { cookie } });

test('compra: detalhe mostra vagas e formulário de compra', async () => {
  const e = await novoEvento(pool, { capacity: 3 });
  const d = await detalhe(e);
  assert.equal(d.statusCode, 200);
  assert.ok(d.body.includes('<p class="vagas">Vagas disponíveis: <span data-vagas>3</span></p>'));
  assert.ok(d.body.includes(`<form method="post" action="/eventos/${e}/comprar">`));
  assert.match(d.body, /<input name="cartao" inputmode="numeric"/);
  assert.ok(!d.body.includes('Ingressos esgotados'));
});

test('compra: participante compra → 303 /meus-ingressos, pendente ocupa vaga', async () => {
  const e = await novoEvento(pool, { capacity: 2 });
  const r = await comprar(p, e, '4000000000000003');
  assert.equal(r.statusCode, 303);
  assert.equal(r.headers.location, '/meus-ingressos');
  assert.ok((await detalhe(e)).body.includes('<span data-vagas>1</span>'));
  const linha = (await meus(p)).body.split('\n').find((l) => l.includes(`data-evento="${e}"`));
  assert.ok(linha);
  assert.match(linha, /data-status="pending"/);
  assert.match(linha, /<td class="status">pendente<\/td>/);
  assert.match(linha, /<td class="codigo">[A-HJKMNP-Y2-9]{8}<\/td>/);
});

test('compra: visitante → 303 /entrar e organizador → 403, sem criar ingresso', async () => {
  const e = await novoEvento(pool);
  const v = await comprar(null, e, '4000000000000001');
  assert.equal(v.statusCode, 303);
  assert.equal(v.headers.location, '/entrar');
  assert.equal((await comprar(a, e, '4000000000000001')).statusCode, 403);
  assert.equal(await contarIngressos(pool, e), 0);
});

test('compra: cartão inválido → 422 com mensagem, sem criar ingresso', async () => {
  const e = await novoEvento(pool);
  for (const c of ['123', '40000000000000011', '']) {
    const r = await comprar(p, e, c);
    assert.equal(r.statusCode, 422);
    assert.ok(r.body.includes('<p class="erro">Cartão inválido: informe os 16 dígitos</p>'));
  }
  assert.equal(await contarIngressos(pool, e), 0);
});

test('compra: rascunho, cancelado e inexistente → 404 sem criar ingresso', async () => {
  const r = await novoEvento(pool, { rascunho: true });
  const c = await novoEvento(pool);
  await pool.query("UPDATE events SET status = 'cancelled' WHERE id = $1", [c]);
  for (const id of [r, c, 'evt_naoexiste']) {
    assert.equal((await comprar(p, id, '4000000000000001')).statusCode, 404, id);
  }
  assert.equal(await contarIngressos(pool, r) + await contarIngressos(pool, c), 0);
});

test('compra: sem vaga → 409 "Ingressos esgotados" e o detalhe troca o formulário pela mensagem', async () => {
  const e = await novoEvento(pool, { capacity: 1 });
  assert.equal((await comprar(p, e, '4000000000000003')).statusCode, 303);
  const d = await detalhe(e);
  assert.ok(d.body.includes('<p class="esgotado">Ingressos esgotados</p>'));
  assert.ok(!d.body.includes('name="cartao"'));
  assert.ok(!d.body.includes('data-vagas'));
  const r = await comprar(p, e, '4000000000000001');
  assert.equal(r.statusCode, 409);
  assert.ok(r.body.includes('<p class="esgotado">Ingressos esgotados</p>'));
  assert.equal(await contarIngressos(pool, e), 1);
});

test('compra: meus ingressos só do participante da sessão, em ordem de compra, com nome do evento', async () => {
  const nome1 = `Primeiro ${unico()}`;
  const nome2 = `Segundo ${unico()}`;
  const e1 = await novoEvento(pool, { nome: nome1 });
  const e2 = await novoEvento(pool, { nome: nome2 });
  const novo = await cadastrar(app, 'Novo', `novo.${unico()}@example.com`, 'senha123');
  await comprar(novo, e1, '4000000000000003');
  await comprar(novo, e2, '4000000000000003');
  await comprar(p, e1, '4000000000000003');
  const corpo = (await meus(novo)).body;
  const linhas = corpo.split('\n').filter((l) => l.includes('class="ingresso"'));
  assert.equal(linhas.length, 2);
  assert.ok(linhas[0].includes(`<td class="evento">${nome1}</td>`));
  assert.ok(linhas[1].includes(`<td class="evento">${nome2}</td>`));
  const codigoP = (await meus(p)).body.split('\n').filter((l) => l.includes(`data-evento="${e1}"`))
    .map((l) => l.replace(/.*<td class="codigo">([^<]*)<.*/, '$1'));
  assert.equal(codigoP.length, 1);
  assert.ok(!corpo.includes(codigoP[0]), 'não vê ingresso de outro participante');
  assert.equal((await app.inject({ method: 'GET', url: '/meus-ingressos' })).headers.location, '/entrar');
  assert.equal((await meus(a)).statusCode, 403);
});
