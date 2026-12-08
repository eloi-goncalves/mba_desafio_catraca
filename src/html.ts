import type { Usuario } from './contas/tipos.ts';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(s: string): string {
  return String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function topo(usuario: Usuario | null): string {
  if (!usuario) {
    return '<nav><a href="/">Catraca</a> · <a href="/entrar">Entrar</a> · <a href="/cadastro">Criar conta</a></nav>';
  }
  const link =
    usuario.role === 'organizer'
      ? '<a href="/organizador/eventos">Meus eventos</a>'
      : '<a href="/meus-ingressos">Meus ingressos</a>';
  return (
    `<nav><a href="/">Catraca</a> · ${link} · <span class="usuario">Olá, ${esc(usuario.name)}</span> ` +
    '<form method="post" action="/sair" style="display:inline"><button type="submit">Sair</button></form></nav>'
  );
}

export function layout(o: { titulo: string; usuario: Usuario | null; corpo: string }): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.titulo)} · Catraca</title>
<style>
body{font-family:system-ui,sans-serif;max-width:960px;margin:0 auto;padding:0 16px;line-height:1.5}
nav{padding:12px 0;border-bottom:1px solid #ccc;margin-bottom:16px}
.erro{color:#b00020}
label{display:block;margin:8px 0}
table{border-collapse:collapse}td,th{padding:4px 8px;border-bottom:1px solid #eee;text-align:left}
</style>
</head>
<body>
<header>${topo(o.usuario)}</header>
<main>
${o.corpo}
</main>
</body>
</html>
`;
}

const REAIS = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 35000 → "R$ 350,00" (espaço comum U+0020). */
export function formatarReais(cents: number): string {
  const sinal = cents < 0 ? '-' : '';
  return `${sinal}R$ ${REAIS.format(Math.abs(cents) / 100)}`;
}

const DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "dd/mm/aaaa HH:MM" em America/Sao_Paulo. */
export function formatarDataHora(d: Date): string {
  const p = Object.fromEntries(DATA_HORA.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}
