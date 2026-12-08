import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, cadastrar, cookieDe, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

const contar = async (email: string) =>
  (await pool.query('SELECT count(*)::int AS n FROM users WHERE email = $1', [email])).rows[0].n as number;

describe('contas: cadastro', () => {
  test('contas: GET /cadastro tem nome, email e senha e nenhum campo de papel', async () => {
    const res = await app.inject({ method: 'GET', url: '/cadastro' });
    assert.equal(res.statusCode, 200);
    for (const n of ['nome', 'email', 'senha']) assert.match(res.body, new RegExp(`name="${n}"`));
    assert.match(res.body, /action="\/cadastro"/);
    assert.doesNotMatch(res.body, /name="(role|papel)"/i);
  });

  test('contas: cadastro válido cria participante, abre sessão e redireciona para /', async () => {
    const u = unico();
    const email = `ana.${u}@example.com`;
    const res = await app.inject({ method: 'POST', url: '/cadastro', ...form({ nome: `Ana ${u}`, email: ` ${email.toUpperCase()} `, senha: 'segredo1' }) });
    assert.equal(res.statusCode, 303);
    assert.equal(res.headers.location, '/');
    const cookie = cookieDe(res);
    assert.ok(cookie);
    const home = await app.inject({ method: 'GET', url: '/', headers: { cookie } });
    assert.match(home.body, new RegExp(`Olá, Ana ${u}`));
    const { rows } = await pool.query('SELECT role, password_hash FROM users WHERE email = $1', [email]);
    assert.equal(rows.length, 1, 'e-mail guardado em minúsculas e sem espaços');
    assert.equal(rows[0].role, 'participant');
    assert.ok(rows[0].password_hash.startsWith('scrypt:'));
    assert.ok(!rows[0].password_hash.includes('segredo1'), 'senha só como hash');
  });

  test('contas: e-mail repetido (qualquer caixa) → 409 sem criar conta', async () => {
    const email = `rep.${unico()}@example.com`;
    await cadastrar(app, 'Primeira', email, 'x123');
    const res = await app.inject({ method: 'POST', url: '/cadastro', ...form({ nome: 'Segunda', email: email.toUpperCase(), senha: 'y123' }) });
    assert.equal(res.statusCode, 409);
    assert.match(res.body, /<p class="erro">E-mail já cadastrado<\/p>/);
    assert.equal(await contar(email), 1);
    assert.equal(cookieDe(res), null);
  });

  test('contas: campo vazio ou e-mail inválido → 422 sem criar conta', async () => {
    const u = unico();
    const casos = [
      { nome: '', email: `v1.${u}@example.com`, senha: 'x123' },
      { nome: '   ', email: `v2.${u}@example.com`, senha: 'x123' },
      { nome: 'Sem email', email: '', senha: 'x123' },
      { nome: 'Sem arroba', email: `v3.${u}.example.com`, senha: 'x123' },
      { nome: 'Sem senha', email: `v4.${u}@example.com`, senha: '' },
      { nome: 'Senha branca', email: `v5.${u}@example.com`, senha: '   ' },
    ];
    for (const c of casos) {
      const res = await app.inject({ method: 'POST', url: '/cadastro', ...form(c) });
      assert.equal(res.statusCode, 422, JSON.stringify(c));
      assert.match(res.body, /<p class="erro">Preencha nome, e-mail e senha válidos<\/p>/);
    }
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM users WHERE email LIKE $1", [`%${u}%`]);
    assert.equal(rows[0].n, 0);
  });

  test('contas: campos role/papel são ignorados (não há cadastro de organizador)', async () => {
    const email = `org.${unico()}@example.com`;
    const res = await app.inject({ method: 'POST', url: '/cadastro',
      ...form({ nome: 'Quer ser org', email, senha: 'x123', role: 'organizer', papel: 'organizer' }) });
    assert.equal(res.statusCode, 303);
    const { rows } = await pool.query('SELECT role FROM users WHERE email = $1', [email]);
    assert.equal(rows[0].role, 'participant');
    const cookie = cookieDe(res)!;
    const area = await app.inject({ method: 'GET', url: '/organizador', headers: { cookie } });
    assert.equal(area.statusCode, 403);
  });
});

describe('contas: entrar e sair', () => {
  test('contas: organizador da seed entra e vai para /organizador/eventos', async () => {
    for (const email of ['organizador.a@catraca.local', 'organizador.b@catraca.local']) {
      const res = await app.inject({ method: 'POST', url: '/entrar', ...form({ email, senha: 'catraca123' }) });
      assert.equal(res.statusCode, 303);
      assert.equal(res.headers.location, '/organizador/eventos');
      assert.ok(cookieDe(res));
    }
  });

  test('contas: participante da seed entra e vai para /', async () => {
    const res = await app.inject({ method: 'POST', url: '/entrar', ...form({ email: 'participante@catraca.local', senha: 'catraca123' }) });
    assert.equal(res.statusCode, 303);
    assert.equal(res.headers.location, '/');
  });

  test('contas: senha errada ou e-mail desconhecido → 401', async () => {
    for (const [email, senha] of [['organizador.a@catraca.local', 'errada'], ['ninguem@example.com', 'catraca123'], ['', '']]) {
      const res = await app.inject({ method: 'POST', url: '/entrar', ...form({ email, senha }) });
      assert.equal(res.statusCode, 401);
      assert.match(res.body, /<p class="erro">E-mail ou senha inválidos<\/p>/);
      assert.equal(cookieDe(res), null);
    }
  });

  test('contas: conta criada pelo cadastro entra; sair limpa a sessão', async () => {
    const u = unico();
    const email = `bia.${u}@example.com`;
    await cadastrar(app, `Bia ${u}`, email, 'senha-bia');
    const cookie = await entrar(app, email, 'senha-bia');
    const logado = await app.inject({ method: 'GET', url: '/', headers: { cookie } });
    assert.match(logado.body, new RegExp(`Olá, Bia ${u}`));

    const sair = await app.inject({ method: 'POST', url: '/sair', headers: { cookie } });
    assert.equal(sair.statusCode, 303);
    assert.equal(sair.headers.location, '/');
    const limpo = sair.cookies.find((c) => c.name === 'catraca_sessao');
    assert.ok(limpo && limpo.value === '', 'cookie de sessão apagado');
    const depois = await app.inject({ method: 'GET', url: '/', headers: { cookie: `catraca_sessao=${limpo.value}` } });
    assert.doesNotMatch(depois.body, /Olá,/);
    assert.match(depois.body, />Entrar</);
  });

  test('contas: cookie adulterado ou de usuário inexistente é tratado como visitante', async () => {
    const cookie = await entrar(app, 'participante@catraca.local', 'catraca123');
    const valor = decodeURIComponent(cookie.split('=').slice(1).join('='));
    const adulterado = `catraca_sessao=${encodeURIComponent(valor.replace(/^usr_./, 'usr_z'))}`;
    const semAssinatura = 'catraca_sessao=usr_qualquer';
    for (const c of [adulterado, semAssinatura]) {
      const res = await app.inject({ method: 'GET', url: '/', headers: { cookie: c } });
      assert.doesNotMatch(res.body, /Olá,/);
    }
  });
});
