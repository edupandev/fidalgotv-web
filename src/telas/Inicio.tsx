/**
 * Início: layout oficial Yumeiro + conteúdos combinados (Yumeiro + fidalGO TV).
 */
import { useDadosInicio } from './inicioDados';
import { InicioYumeiro } from './InicioYumeiro';

export function Inicio() {
  const dados = useDadosInicio();
  return <InicioYumeiro dados={dados} />;
}
