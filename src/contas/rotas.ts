import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from '../db.ts';
import { esc, layout } from '../html.ts';
import { novoId } from '../ids.ts';
import { exigeOrganizador } from './guardas.ts';
import { conferirSenha, gerarHash } from './senha.ts';
import { abrirSessao, fecharSessao } from './sessao.ts';
import type { Usuario } from './tipos.ts';

type Corpo = Record<string, unknown> | undefined;

function campo(corpo: Corpo, nome: string): string {
  const v = corpo?.[nome];
  return typeof v === 'string' ? v : '';
}

function erro(msg: string | undefined): string {
  return msg ? `<p class="erro">${esc(msg)}</p>` : '';
}

function formCadastro(o: { nome?: string; email?: string; erro?: string } = {}): string {
  return `<h1>Criar conta</h1>
${erro(o.erro)}
<form method="post" action="/cadastro">
<label>Nome <input name="nome" value="${esc(o.nome ?? '')}" required></label>
<label>E-mail <input name="email" type="email" value="${esc(o.email ?? '')}" required></label>
<label>Senha <input name="senha" type="password" required></label>
<button type="submit">Criar conta</button>
</form>
<p>Já tem conta? <a href="/entrar">Entrar</a></p>`;
}

function formEntrar(o: { email?: string; erro?: string } = {}): string {
  return `<h1>Entrar</h1>
${erro(o.erro)}
<form method="post" action="/entrar">
<label>E-mail <input name="email" type="email" value="${esc(o.email ?? '')}" required></label>
<label>Senha <input name="senha" type="password" required></label>
<button type="submit">Entrar</button>
</form>
<p>Ainda não tem conta? <a href="/cadastro">Criar conta</a></p>`;
}

function pagina(req: FastifyRequest, reply: FastifyReply, codigo: number, titulo: string, corpo: string): FastifyReply {
  return reply
    .code(codigo)
    .type('text/html; charset=utf-8')
    .send(layout({ titulo, usuario: req.usuario, corpo }));
}

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function registrarRotasContas(app: FastifyInstance, pool: Pool): void {
  app.get('/cadastro', async (req, reply) => pagina(req, reply, 200, 'Criar conta', formCadastro()));

  app.post('/cadastro', async (req, reply) => {
    const corpo = req.body as Corpo;
    const nome = campo(corpo, 'nome').trim();
    const email = normalizarEmail(campo(corpo, 'email'));
    const senha = campo(corpo, 'senha');
    if (!nome || !email || !email.includes('@') || !senha.trim()) {
      return pagina(req, reply, 422, 'Criar conta',
        formCadastro({ nome, email, erro: 'Preencha nome, e-mail e senha válidos' }));
    }
    const id = novoId('usr');
    const { rowCount } = await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, 'participant')
       ON CONFLICT (email) DO NOTHING`,
      [id, nome, email, await gerarHash(senha)],
    );
    if (rowCount === 0) {
      return pagina(req, reply, 409, 'Criar conta', formCadastro({ nome, email, erro: 'E-mail já cadastrado' }));
    }
    abrirSessao(reply, id);
    return reply.redirect('/', 303);
  });

  app.get('/entrar', async (req, reply) => pagina(req, reply, 200, 'Entrar', formEntrar()));

  app.post('/entrar', async (req, reply) => {
    const corpo = req.body as Corpo;
    const email = normalizarEmail(campo(corpo, 'email'));
    const senha = campo(corpo, 'senha');
    const { rows } = await pool.query<Usuario & { password_hash: string }>(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
      [email],
    );
    const u = rows[0];
    if (!u || !(await conferirSenha(senha, u.password_hash))) {
      return pagina(req, reply, 401, 'Entrar', formEntrar({ email, erro: 'E-mail ou senha inválidos' }));
    }
    abrirSessao(reply, u.id);
    return reply.redirect(u.role === 'organizer' ? '/organizador/eventos' : '/', 303);
  });

  app.post('/sair', async (_req, reply) => {
    fecharSessao(reply);
    return reply.redirect('/', 303);
  });

  app.get('/organizador', { preHandler: exigeOrganizador }, async (req, reply) =>
    pagina(req, reply, 200, 'Área do organizador',
      '<h1>Área do organizador</h1><p><a href="/organizador/eventos">Meus eventos</a></p>'));

  // Índice provisório de "Meus eventos" (destino do login do organizador). A F02 remove esta
  // rota ao registrar a lista real em src/eventos/.
  app.get('/organizador/eventos', { preHandler: exigeOrganizador }, async (req, reply) =>
    pagina(req, reply, 200, 'Meus eventos', '<h1>Meus eventos</h1>'));
}
