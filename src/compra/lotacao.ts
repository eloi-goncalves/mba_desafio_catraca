import { registrarValidacaoDeEdicao, type ValidacaoDeEdicao } from '../eventos/edicao.ts';
import { ocupadas } from './reserva.ts';

/** R03: com o evento já travado pela edição (F02), a lotação nova não pode ficar abaixo das ocupadas. */
export const validarLotacao: ValidacaoDeEdicao = async (tx, atual, novos) => {
  const n = await ocupadas(tx, atual.id);
  return novos.capacity < n ? `A lotação não pode ser menor que as vagas ocupadas (${n})` : null;
};

let registrado = false;

export function registrarValidacaoDeLotacao(): void {
  if (registrado) return;
  registrado = true;
  registrarValidacaoDeEdicao(validarLotacao);
}
