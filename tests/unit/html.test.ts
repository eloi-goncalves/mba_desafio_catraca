import assert from 'node:assert/strict';
import { test } from 'node:test';
import { esc, formatarDataHora, formatarReais, layout } from '../../src/html.ts';

test('html: esc escapa < > & " \'', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('html: formatarReais usa R$ com espaço comum e vírgula decimal', () => {
  assert.equal(formatarReais(35000), 'R$ 350,00');
  assert.equal(formatarReais(0), 'R$ 0,00');
  assert.equal(formatarReais(123456789), 'R$ 1.234.567,89');
});

test('html: formatarDataHora em America/Sao_Paulo', () => {
  assert.equal(formatarDataHora(new Date('2027-03-10T23:30:00Z')), '10/03/2027 20:30');
  assert.equal(formatarDataHora(new Date('2027-03-11T03:05:00Z')), '11/03/2027 00:05');
});

test('html: layout mostra Entrar/Criar conta para visitante e Olá/Sair para logado', () => {
  const v = layout({ titulo: 'T', usuario: null, corpo: '' });
  assert.match(v, />Entrar</);
  assert.match(v, />Criar conta</);
  const p = layout({ titulo: 'T', usuario: { id: 'usr_x', name: '<Ana>', email: 'a@x', role: 'participant' }, corpo: '' });
  assert.match(p, /<span class="usuario">Olá, &lt;Ana&gt;<\/span>/);
  assert.match(p, /action="\/sair"/);
  assert.match(p, /href="\/meus-ingressos"/);
  const o = layout({ titulo: 'T', usuario: { id: 'usr_y', name: 'Org', email: 'o@x', role: 'organizer' }, corpo: '' });
  assert.match(o, /href="\/organizador\/eventos"/);
});
