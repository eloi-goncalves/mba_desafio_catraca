import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Pool } from '../../src/db.ts';
import { editarEvento, registrarValidacaoDeEdicao, removerValidacaoDeEdicao, type ValidacaoDeEdicao } from '../../src/eventos/edicao.ts';
import {
  criarEvento,
  eventoDoOrganizador,
  eventoPublicado,
  eventosDoOrganizador,
  eventosPublicados,
  publicarEvento,
} from '../../src/eventos/repo.ts';
import type { DadosEvento } from '../../src/eventos/tipos.ts';
import { seed } from '../../src/seed.ts';
import { prepararBanco, unico } from '../helpers/banco.ts';
import { EMAIL_A, EMAIL_B, idDoUsuario } from '../helpers/eventos.ts';

let pool: Pool;
let a: string;
let b: string;
before(async () => {
  pool = await prepararBanco();
  await seed(pool);
  a = await idDoUsuario(pool, EMAIL_A);
  b = await idDoUsuario(pool, EMAIL_B);
});
after(async () => { await pool.end(); });

function dados(name: string): DadosEvento {
  return { name, startsAt: new Date(Date.now() + 30 * 864e5), venue: 'Bar', capacity: 2, priceCents: 10000 };
}

test('repo: evento nasce rascunho com id evt_ e fica fora dos publicados', async () => {
  const e = await criarEvento(pool, a, dados(`R ${unico()}`));
  assert.match(e.id, /^evt_[a-z0-9]{10}$/);
  assert.equal(e.status, 'draft');
  assert.equal(e.organizerId, a);
  assert.equal(await eventoPublicado(pool, e.id), null);
  assert.ok(!(await eventosPublicados(pool)).some((x) => x.id === e.id));
});

test('repo: posse — B não enxerga nem publica evento de A', async () => {
  const e = await criarEvento(pool, a, dados(`P ${unico()}`));
  assert.equal((await eventoDoOrganizador(pool, e.id, a))?.id, e.id);
  assert.equal(await eventoDoOrganizador(pool, e.id, b), null);
  assert.ok((await eventosDoOrganizador(pool, a)).some((x) => x.id === e.id));
  assert.ok(!(await eventosDoOrganizador(pool, b)).some((x) => x.id === e.id));
  assert.equal(await publicarEvento(pool, e.id, b), 'nao_encontrado');
  assert.equal(await publicarEvento(pool, 'evt_inexiste0', a), 'nao_encontrado');
  assert.equal(await publicarEvento(pool, e.id, a), 'ok');
  assert.equal(await publicarEvento(pool, e.id, a), 'conflito');
  assert.equal((await eventoPublicado(pool, e.id))?.id, e.id);
  assert.ok((await eventosPublicados(pool)).some((x) => x.id === e.id));
});

test('repo: editarEvento altera só o do dono; B → 404 sem efeito', async () => {
  const e = await criarEvento(pool, a, dados(`E ${unico()}`));
  const novos = { ...dados('Novo nome'), capacity: 3, priceCents: 15000 };
  assert.deepEqual(await editarEvento(pool, e.id, b, novos), { ok: false, status: 404, erros: [] });
  assert.equal((await eventoDoOrganizador(pool, e.id, a))?.name, e.name);
  assert.deepEqual(await editarEvento(pool, e.id, a, novos), { ok: true });
  const depois = await eventoDoOrganizador(pool, e.id, a);
  assert.equal(depois?.name, 'Novo nome');
  assert.equal(depois?.capacity, 3);
  assert.equal(depois?.priceCents, 15000);
});

test('repo: validação de edição registrada roda com a linha travada e impede o UPDATE', async () => {
  const e = await criarEvento(pool, a, dados(`V ${unico()}`));
  let travada = false;
  const v: ValidacaoDeEdicao = async (tx, atual, novos) => {
    // A linha está travada por esta transação: outra sessão não consegue travá-la.
    const outra = await pool.connect();
    try {
      await outra.query('BEGIN');
      const r = await outra.query('SELECT id FROM events WHERE id = $1 FOR UPDATE SKIP LOCKED', [atual.id]);
      travada = r.rowCount === 0;
      await outra.query('ROLLBACK');
    } finally {
      outra.release();
    }
    assert.ok(tx);
    return novos.capacity < atual.capacity ? 'Lotação menor que a atual' : null;
  };
  registrarValidacaoDeEdicao(v);
  try {
    const r = await editarEvento(pool, e.id, a, { ...dados('Outro'), capacity: 1 });
    assert.deepEqual(r, { ok: false, status: 422, erros: ['Lotação menor que a atual'] });
    assert.ok(travada, 'linha travada durante a validação');
    const atual = await eventoDoOrganizador(pool, e.id, a);
    assert.equal(atual?.name, e.name);
    assert.equal(atual?.capacity, 2);
  } finally {
    removerValidacaoDeEdicao(v);
  }
});
