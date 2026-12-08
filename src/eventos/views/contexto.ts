import type { Usuario } from '../../contas/tipos.ts';
import type { Executor } from '../../db.ts';
import type { Evento } from '../tipos.ts';

export interface GestaoContexto {
  evento: Evento;
  db: Executor;
  usuario: Usuario;
  mensagemCheckin?: string;
}
