import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../src/db.ts';
import { seed } from '../../src/seed.ts';
import { appDeTeste, entrar, form } from '../helpers/app.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { EMAIL_A, EMAIL_P, SENHA, camposEvento } from '../helpers/eventos.ts';

let pool: Pool;
let app: FastifyInstance;
before(async () => { pool = await prepararBanco(); await seed(pool); app = await appDeTeste(pool); });
after(async () => { await app.close(); await pool.end(); });

const URL_NOVO = '/organizador/eventos/novo';

async function contar(prefixo: string): Promise<number> {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM events WHERE name LIKE $1', [`${prefixo}%`]);
  return rows[0].n;
}

test('XF-01: organizador A da seed entra e cria evento em /organizador/eventos/novo', async () => {
  const cookie = await entrar(app, EMAIL_A, SENHA);
  const get = await app.inject({ method: 'GET', url: URL_NOVO, headers: { cookie } });
  assert.equal(get.statusCode, 200);
  const nome = `XF01 A ${unico()}`;
  const f = form(camposEvento(nome));
  const post = await app.inject({ method: 'POST', url: URL_NOVO, payload: f.payload, headers: { ...f.headers, cookie } });
  assert.equal(post.statusCode, 303);
  assert.match(String(post.headers.location), /^\/organizador\/eventos\/evt_[a-z0-9]{10}$/);
  assert.equal(await contar(nome), 1);
});

test('XF-01: visitante → 303 /entrar; participante da seed → 403; nenhum evento criado', async () => {
  const p = await entrar(app, EMAIL_P, SENHA);
  const prefixo = `XF01 X ${unico()}`;
  for (const [cookie, esperado] of [[undefined, 303], [p, 403]] as const) {
    const headers: Record<string, string> = cookie ? { cookie } : {};
    const get = await app.inject({ method: 'GET', url: URL_NOVO, headers });
    assert.equal(get.statusCode, esperado);
    const f = form(camposEvento(`${prefixo} ${esperado}`));
    const post = await app.inject({ method: 'POST', url: URL_NOVO, payload: f.payload, headers: { ...f.headers, ...headers } });
    assert.equal(post.statusCode, esperado);
    if (esperado === 303) {
      assert.equal(get.headers.location, '/entrar');
      assert.equal(post.headers.location, '/entrar');
    } else {
      assert.match(post.body, /Acesso negado/);
    }
  }
  assert.equal(await contar(prefixo), 0);
});
