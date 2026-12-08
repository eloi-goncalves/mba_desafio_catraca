import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { MSG } from '../../src/eventos/validacao.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { EMAIL_A, EMAIL_B, SENHA, camposEvento, inicioEmDias } from '../helpers/eventos.ts';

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

async function criar(cookie: string, campos: Record<string, string>) {
  return app.inject({ method: 'POST', url: '/organizador/eventos/novo', ...withCookie(cookie, campos) });
}
function withCookie(cookie: string, campos: Record<string, string>) {
  const f = form(campos);
  return { payload: f.payload, headers: { ...f.headers, cookie } };
}
async function criarOk(nome: string, extra: Record<string, string> = {}): Promise<string> {
  const res = await criar(ca, camposEvento(nome, extra));
  assert.equal(res.statusCode, 303, res.body);
  const m = /^\/organizador\/eventos\/(evt_[a-z0-9]{10})$/.exec(String(res.headers.location));
  assert.ok(m, String(res.headers.location));
  return m[1];
}
async function linha(id: string) {
  const { rows } = await pool.query('SELECT name, capacity, price_cents, status, starts_at FROM events WHERE id = $1', [id]);
  return rows[0];
}
async function contarPorNome(nome: string): Promise<number> {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM events WHERE name = $1', [nome]);
  return rows[0].n;
}

describe('eventos: área do organizador', () => {
  test('formulário de novo evento tem os cinco campos', async () => {
    const res = await app.inject({ method: 'GET', url: '/organizador/eventos/novo', headers: { cookie: ca } });
    assert.equal(res.statusCode, 200);
    for (const n of ['nome', 'inicio', 'local', 'lotacao', 'preco']) assert.match(res.body, new RegExp(`name="${n}"`));
    assert.match(res.body, /type="datetime-local"/);
  });

  test('criar válido → 303 para a gestão, como rascunho', async () => {
    const nome = `Criar ${unico()}`;
    const id = await criarOk(nome);
    const l = await linha(id);
    assert.equal(l.name, nome);
    assert.equal(l.status, 'draft');
    assert.equal(l.price_cents, 10000);
  });

  test('inválidos → 422 com a mensagem e nada criado (R01)', async () => {
    const casos: Array<[Record<string, string>, string]> = [
      [{ lotacao: '0' }, MSG.lotacao],
      [{ lotacao: '1.5' }, MSG.lotacao],
      [{ preco: '0' }, MSG.preco],
      [{ preco: '0,00' }, MSG.preco],
      [{ local: '' }, MSG.local],
      [{ inicio: inicioEmDias(-1) }, MSG.inicioPassado],
    ];
    for (const [extra, msg] of casos) {
      const nome = `Invalido ${unico()}`;
      const res = await criar(ca, camposEvento(nome, extra));
      assert.equal(res.statusCode, 422, JSON.stringify(extra));
      assert.match(res.body, /<ul class="erros">/);
      assert.ok(res.body.includes(msg), msg);
      assert.ok(res.body.includes(`value="${nome}"`), 'formulário volta preenchido');
      assert.equal(await contarPorNome(nome), 0);
    }
    const semNome = await criar(ca, camposEvento(''));
    assert.equal(semNome.statusCode, 422);
    assert.ok(semNome.body.includes(MSG.nome));
  });

  test('página de gestão: dados, editar, publicar e espaços reservados (R04)', async () => {
    const nome = `Gestao ${unico()}`;
    const id = await criarOk(nome);
    const res = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: ca } });
    assert.equal(res.statusCode, 200);
    assert.ok(res.body.includes(`<h1>${nome}</h1>`));
    assert.ok(res.body.includes('data-status="draft"'));
    assert.ok(res.body.includes('R$ 100,00'));
    assert.match(res.body, /\d{2}\/\d{2}\/\d{4} 20:00/);
    assert.ok(res.body.includes(`action="/organizador/eventos/${id}/editar"`));
    assert.ok(res.body.includes(`action="/organizador/eventos/${id}/publicar"`));
    for (const s of ['cancelamento', 'checkin', 'painel']) assert.ok(res.body.includes(`id="${s}"`), s);
  });

  test('editar lotação para mais e preço → 303 e valores novos (CA-F02-05)', async () => {
    const nome = `Editar ${unico()}`;
    const id = await criarOk(nome);
    const res = await app.inject({
      method: 'POST', url: `/organizador/eventos/${id}/editar`,
      ...withCookie(ca, camposEvento(nome, { lotacao: '3', preco: '150,00' })),
    });
    assert.equal(res.statusCode, 303);
    assert.equal(res.headers.location, `/organizador/eventos/${id}`);
    const l = await linha(id);
    assert.equal(l.capacity, 3);
    assert.equal(l.price_cents, 15000);
    const gestao = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: ca } });
    assert.ok(gestao.body.includes('R$ 150,00'));
  });

  test('editar com data passada ou lotação 0 → 422 e nada muda (R01 na edição)', async () => {
    const nome = `EditarRuim ${unico()}`;
    const id = await criarOk(nome);
    const antes = await linha(id);
    for (const [extra, msg] of [[{ inicio: inicioEmDias(-1) }, MSG.inicioPassado], [{ lotacao: '0' }, MSG.lotacao]] as const) {
      const res = await app.inject({
        method: 'POST', url: `/organizador/eventos/${id}/editar`,
        ...withCookie(ca, camposEvento(`${nome} X`, extra)),
      });
      assert.equal(res.statusCode, 422);
      assert.ok(res.body.includes(msg));
      assert.ok(res.body.includes('id="checkin"'), 'volta para a página de gestão');
    }
    assert.deepEqual(await linha(id), antes);
  });

  test('publicar → 303; de novo → 409', async () => {
    const id = await criarOk(`Pub ${unico()}`);
    const r1 = await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: ca } });
    assert.equal(r1.statusCode, 303);
    assert.equal((await linha(id)).status, 'published');
    const gestao = await app.inject({ method: 'GET', url: `/organizador/eventos/${id}`, headers: { cookie: ca } });
    assert.ok(gestao.body.includes('data-status="published"'));
    assert.ok(!gestao.body.includes('/publicar"'), 'sem botão de publicar');
    const r2 = await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, headers: { cookie: ca } });
    assert.equal(r2.statusCode, 409);
    assert.ok(r2.body.includes('Só evento em rascunho pode ser publicado'));
  });
});

describe('eventos: posse entre organizadores (R13)', () => {
  test('lista de B não contém evento de A; lista de A contém', async () => {
    const nome = `Segredo ${unico()}`;
    const id = await criarOk(nome);
    const la = await app.inject({ method: 'GET', url: '/organizador/eventos', headers: { cookie: ca } });
    assert.ok(la.body.includes(nome));
    assert.ok(la.body.includes(`data-id="${id}"`));
    assert.ok(la.body.includes('href="/organizador/eventos/novo"'));
    const lb = await app.inject({ method: 'GET', url: '/organizador/eventos', headers: { cookie: cb } });
    assert.equal(lb.statusCode, 200);
    assert.ok(!lb.body.includes(nome));
    assert.ok(!lb.body.includes(id));
  });

  test('B em GET/editar/publicar de evento de A → 404 genérico, sem dados e sem efeito', async () => {
    const nome = `Alheio ${unico()}`;
    const id = await criarOk(nome);
    const antes = await linha(id);
    const inexistente = await app.inject({ method: 'GET', url: '/organizador/eventos/evt_naoexiste', headers: { cookie: ca } });
    assert.equal(inexistente.statusCode, 404);
    const reqs = [
      { method: 'GET' as const, url: `/organizador/eventos/${id}`, headers: { cookie: cb } },
      { method: 'POST' as const, url: `/organizador/eventos/${id}/editar`, ...withCookie(cb, camposEvento('Invadido', { lotacao: '99', preco: '1' })) },
      { method: 'POST' as const, url: `/organizador/eventos/${id}/editar`, ...withCookie(cb, camposEvento('', { lotacao: '0' })) },
      { method: 'POST' as const, url: `/organizador/eventos/${id}/publicar`, headers: { cookie: cb } },
    ];
    for (const r of reqs) {
      const res = await app.inject(r);
      assert.equal(res.statusCode, 404, `${r.method} ${r.url}`);
      assert.equal(res.body, inexistente.body.replace('Organizador A', 'Organizador B'), 'mesma página do inexistente');
      for (const vaza of [nome, id, 'Bar do Teste', 'R$ 100,00', 'data-status']) assert.ok(!res.body.includes(vaza), vaza);
    }
    assert.deepEqual(await linha(id), antes);
  });
});
