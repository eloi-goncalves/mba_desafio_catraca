import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MSG,
  converterInicio,
  converterPreco,
  formatarInicioLocal,
  validarFormularioEvento,
} from '../../src/eventos/validacao.ts';

const AGORA = new Date('2026-12-08T12:00:00Z');
const VALIDO = { nome: 'Show', inicio: '2027-01-10T20:00', local: 'Bar', lotacao: '2', preco: '100,00' };

test('converterPreco: formatos aceitos sem ponto flutuante', () => {
  assert.equal(converterPreco('100,00'), 10000);
  assert.equal(converterPreco('150'), 15000);
  assert.equal(converterPreco('100,5'), 10050);
  assert.equal(converterPreco('100.05'), 10005);
  assert.equal(converterPreco('0,50'), 50);
  for (const ruim of ['abc', '', '1,234', '-1', '1.000,00', '10,']) assert.equal(converterPreco(ruim), null, ruim);
});

test('converterInicio: America/Sao_Paulo', () => {
  assert.equal(converterInicio('2027-01-10T20:00')?.toISOString(), '2027-01-10T23:00:00.000Z');
  assert.equal(converterInicio('2027-07-01T00:30:15')?.toISOString(), '2027-07-01T03:30:15.000Z');
  for (const ruim of ['', '2027-02-30T10:00', '2027-01-10 20:00', '2027-01-10T24:00', 'amanhã']) {
    assert.equal(converterInicio(ruim), null, ruim);
  }
  assert.equal(formatarInicioLocal(new Date('2027-01-10T23:00:00Z')), '2027-01-10T20:00');
});

test('validarFormularioEvento: válido devolve dados normalizados', () => {
  const r = validarFormularioEvento({ ...VALIDO, nome: '  Show  ' }, AGORA);
  assert.deepEqual(r.erros, []);
  assert.deepEqual(r.dados, {
    name: 'Show', venue: 'Bar', capacity: 2, priceCents: 10000, startsAt: new Date('2027-01-10T23:00:00Z'),
  });
});

test('validarFormularioEvento: lotação 0, 1.5 e -1 rejeitadas', () => {
  for (const lotacao of ['0', '1.5', '-1', '', 'x', '100001']) {
    const r = validarFormularioEvento({ ...VALIDO, lotacao }, AGORA);
    assert.equal(r.dados, undefined, lotacao);
    assert.deepEqual(r.erros, [MSG.lotacao], lotacao);
  }
});

test('validarFormularioEvento: preço 0, 0,00 e abc rejeitados', () => {
  for (const preco of ['0', '0,00', 'abc', '', '-5']) {
    const r = validarFormularioEvento({ ...VALIDO, preco }, AGORA);
    assert.deepEqual(r.erros, [MSG.preco], preco);
  }
});

test('validarFormularioEvento: data passada ou agora rejeitada; inválida tem outra mensagem', () => {
  assert.deepEqual(validarFormularioEvento({ ...VALIDO, inicio: '2026-12-07T20:00' }, AGORA).erros, [MSG.inicioPassado]);
  assert.deepEqual(validarFormularioEvento({ ...VALIDO, inicio: '2026-12-08T09:00' }, AGORA).erros, [MSG.inicioPassado]);
  assert.deepEqual(validarFormularioEvento({ ...VALIDO, inicio: 'xx' }, AGORA).erros, [MSG.inicioInvalido]);
});

test('validarFormularioEvento: campo faltando ou vazio rejeitado', () => {
  assert.deepEqual(validarFormularioEvento({}, AGORA).erros, [MSG.nome, MSG.local, MSG.inicioInvalido, MSG.lotacao, MSG.preco]);
  assert.deepEqual(validarFormularioEvento({ ...VALIDO, nome: '   ' }, AGORA).erros, [MSG.nome]);
  assert.deepEqual(validarFormularioEvento({ ...VALIDO, local: '' }, AGORA).erros, [MSG.local]);
});
