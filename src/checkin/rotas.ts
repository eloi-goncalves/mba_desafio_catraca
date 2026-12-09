import type { FastifyInstance } from 'fastify';
import { exigeOrganizador } from '../contas/guardas.ts';
import type { Usuario } from '../contas/tipos.ts';
import type { Pool } from '../db.ts';
import { eventoDoOrganizador } from '../eventos/repo.ts';
import { renderGestao } from '../eventos/views/gestao.ts';
import { naoEncontrado, pagina } from '../eventos/views/paginas.ts';
import { fazerCheckin } from './checkin.ts';

/** POST /organizador/eventos/:id/checkin — só o dono (R04, R13); evento alheio responde 404 sem efeito. */
export function registrarRotasCheckin(app: FastifyInstance, pool: Pool): void {
  app.post<{ Params: { id: string } }>('/organizador/eventos/:id/checkin', { preHandler: exigeOrganizador }, async (req, reply) => {
    const usuario = req.usuario as Usuario;
    const evento = await eventoDoOrganizador(pool, req.params.id, usuario.id);
    if (!evento) return naoEncontrado(req, reply);
    const corpo = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const codigo = typeof corpo.codigo === 'string' ? corpo.codigo : '';
    const mensagemCheckin = await fazerCheckin(pool, evento.id, codigo);
    return pagina(req, reply, 200, evento.name, await renderGestao({ evento, db: pool, usuario, mensagemCheckin }));
  });
}
