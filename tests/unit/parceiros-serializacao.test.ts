import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerJson, validarCorpoCompra } from '../../src/parceiros/compra.ts';
import { formatarStartsAt, serializarEvento } from '../../src/parceiros/eventos.ts';
import { serializarIngresso } from '../../src/parceiros/ingressos.ts';

test('parceiros: formatarStartsAt em America/Sao_Paulo com offset e segundos', () => {
  assert.equal(formatarStartsAt(new Date('2027-01-10T23:00:00Z')), '2027-01-10T20:00:00-03:00');
  assert.equal(formatarStartsAt(new Date('2026-12-06T00:00:00Z')), '2026-12-05T21:00:00-03:00');
  assert.equal(formatarStartsAt(new Date('2027-07-01T03:05:09Z')), '2027-07-01T00:05:09-03:00');
});

test('parceiros: serializarEvento com as chaves do contrato, na ordem', () => {
  const e = serializarEvento(
    {
      id: 'evt_8f2k', organizerId: 'usr_x', name: 'Jazz no Porão', startsAt: new Date('2026-12-06T00:00:00Z'),
      venue: 'Porão', capacity: 2, priceCents: 10000, status: 'published', createdAt: new Date(),
    },
    2,
  );
  assert.equal(
    JSON.stringify(e),
    '{"id":"evt_8f2k","name":"Jazz no Porão","startsAt":"2026-12-05T21:00:00-03:00","priceCents":10000,"availableSeats":2}',
  );
});

test('parceiros: serializarIngresso com as chaves do contrato, na ordem', () => {
  const t = serializarIngresso({
    id: 'tkt_51xq', eventId: 'evt_8f2k', userId: null, buyerEmail: 'a@example.com', code: 'K7Q2M9XA',
    status: 'confirmed', priceCents: 10000, checkedIn: false, createdAt: new Date(),
  });
  assert.equal(
    JSON.stringify(t),
    '{"ticketId":"tkt_51xq","code":"K7Q2M9XA","eventId":"evt_8f2k","status":"confirmed","checkedIn":false}',
  );
});

test('parceiros: validarCorpoCompra aceita só e-mail válido e cartão string de 16 dígitos', () => {
  assert.deepEqual(validarCorpoCompra({ buyerEmail: 'ana@example.com', cardNumber: '4000000000000001', x: 1 }),
    { buyerEmail: 'ana@example.com', cardNumber: '4000000000000001' });
  for (const c of [
    null, undefined, 'x', 42, [], {},
    { cardNumber: '4000000000000001' },
    { buyerEmail: 'ana@example.com' },
    { buyerEmail: 'nao-e-email', cardNumber: '4000000000000001' },
    { buyerEmail: 'ana@example.com', cardNumber: '123' },
    { buyerEmail: 'ana@example.com', cardNumber: 4000000000000001 },
    { buyerEmail: 'ana@example.com', cardNumber: '40000000000000011' },
    { buyerEmail: 'ana@example.com', cardNumber: '400000000000000a' },
  ]) {
    assert.equal(validarCorpoCompra(c), null, JSON.stringify(c));
  }
  assert.equal(lerJson('{'), undefined);
  assert.equal(lerJson(''), undefined);
  assert.deepEqual(lerJson('{"a":1}'), { a: 1 });
});
