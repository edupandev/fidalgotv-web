/**
 * Abertura fidalGO: o emblema de titânio surge e o logótipo "fidalGO" aparece
 * com o brilho metálico. Leve (só CSS), pula com clique ou tecla e não roda na TV.
 */
import { useEffect, useState } from 'react';
import { ehTv } from '../plataforma/tv';
import { MarcaFidalGo } from './MarcaFidalGo';
import './Abertura.css';

const DURACAO_MS = 1700;
const SAIDA_MS = 300;

export function Abertura() {
  const [saindo, setSaindo] = useState(false);
  const [fim, setFim] = useState(() => ehTv() || sessionStorage.getItem('fidalgo-abertura') === '1');

  useEffect(() => {
    if (fim) return;
    try { sessionStorage.setItem('fidalgo-abertura', '1'); } catch { /* sem armazenamento */ }
    const encerrar = () => {
      setSaindo(true);
      window.setTimeout(() => setFim(true), SAIDA_MS);
    };
    const relogio = window.setTimeout(encerrar, DURACAO_MS);
    window.addEventListener('keydown', encerrar, { once: true });
    return () => {
      window.clearTimeout(relogio);
      window.removeEventListener('keydown', encerrar);
    };
  }, [fim]);

  if (fim) return null;
  return (
    <div className={`abertura ${saindo ? 'saindo' : ''}`} onClick={() => setSaindo(true)}
      onTransitionEnd={() => saindo && setFim(true)} role="presentation" aria-label="fidalGO">
      <div className="abertura-fidalgo">
        <MarcaFidalGo tamanho={84} />
      </div>
    </div>
  );
}
