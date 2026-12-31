/**
 * Os dados do Início, iguais nos dois visuais (o atual e o novo, Ajustes >
 * Visual): Continue assistindo, Ao vivo agora, favoritos e as fileiras de
 * destaques do catálogo, mais o título "sob o ponteiro" que vai para o
 * destaque do alto. Antes ficava tudo dentro de `Inicio.tsx`; separado para o
 * visual novo não ter uma segunda cópia da lógica.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Destaque } from '../components/Telas';
import { useCanais } from '../hooks/useCanais';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { useListas } from '../services/listas';
import { lista as listaAndamento } from '../services/continuar';
import { getCurrentProgram, onEPGUpdate } from '../services/epgService';
import { destaques, type FilaDestaque, type ItemDestaque } from '../services/vodService';
import { aoMudar as aoMudarVodFav, lista as vodFavoritos } from '../services/vodFavoritos';
import type { Channel } from '../types/channel';
import { useHeroiVod } from './compartilhado';
import { CHAVE_AO_INICIAR } from './Ajustes';

/** Quantos cartões "Ao vivo agora" cabem numa fileira. */
const AO_VIVO_MAX = 30;

export interface CanalNoAr { canal: Channel; titulo: string; progresso: number }

export interface DadosInicio {
  links: { canais: string; filmes: string };
  andamento: ReturnType<typeof listaAndamento>;
  noAr: CanalNoAr[];
  favCanais: Channel[];
  vodFav: ReturnType<typeof vodFavoritos>;
  filas: FilaDestaque[];
  /** O título em destaque no alto (o sob o ponteiro, ou o primeiro do catálogo). */
  heroi: Destaque | null;
  /** O item do catálogo por trás do destaque, para o botão de abrir. */
  itemHeroi: ItemDestaque | null;
  /** Leva um título ao destaque (com uma pausa, para não piscar ao passar o mouse). */
  passarSob: (item: ItemDestaque) => void;
}

export function useDadosInicio(): DadosInicio {
  const navigate = useNavigate();
  const canais = useCanais();
  const links = useListas();
  const [filas, setFilas] = useState<FilaDestaque[]>([]);
  const [favoritos] = useLocalStorage<string[]>('tv-favorites', []);
  const [tic, tique] = useState(0);
  const [sob, setSob] = useState<ItemDestaque | null>(null);
  const timerSob = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passarSob = useCallback((item: ItemDestaque) => {
    if (timerSob.current) clearTimeout(timerSob.current);
    timerSob.current = setTimeout(() => setSob(item), 800);
  }, []);
  const [vodFav, setVodFav] = useState(vodFavoritos);
  const [andamento] = useState(listaAndamento);

  useEffect(() => { void destaques().then(setFilas); }, []);
  useEffect(() => () => { if (timerSob.current) clearTimeout(timerSob.current); }, []);

  // Ajustes > Ao iniciar > último canal: só na entrada da visita, para o botão
  // Início continuar levando ao Início.
  useEffect(() => {
    if (sessionStorage.getItem('saimo-entrada')) return;
    sessionStorage.setItem('saimo-entrada', '1');
    try {
      const ao = JSON.parse(localStorage.getItem(CHAVE_AO_INICIAR) || '"inicio"');
      if (ao === 'ultimo' && localStorage.getItem('tv-last-channel')) navigate('/tv', { replace: true });
    } catch { /* valor ilegível: fica no Início */ }
  }, [navigate]);
  useEffect(() => aoMudarVodFav(() => setVodFav(vodFavoritos())), []);
  // O programa no ar muda sozinho: redesenha quando o guia chega e a cada minuto.
  useEffect(() => {
    const parar = onEPGUpdate(() => tique((n) => n + 1));
    const id = window.setInterval(() => tique((n) => n + 1), 60_000);
    return () => { parar(); window.clearInterval(id); };
  }, []);

  const noAr = useMemo(() => {
    void tic; // o relógio do minuto: refaz a lista quando o programa no ar muda
    const lista: CanalNoAr[] = [];
    for (const canal of canais) {
      if (lista.length >= AO_VIVO_MAX) break;
      const p = getCurrentProgram(canal.id);
      if (p?.current) lista.push({ canal, titulo: p.current.title, progresso: p.progress });
    }
    return lista;
  }, [canais, tic]);

  const favCanais = useMemo(
    () => favoritos.map((id) => canais.find((c) => c.id === id)).filter((c): c is Channel => !!c),
    [favoritos, canais]);

  const primeiro = filas[0]?.itens[0] ?? null;
  const itemHeroi = sob ?? primeiro;
  const heroi = useHeroiVod(itemHeroi);

  return { links, andamento, noAr, favCanais, vodFav, filas, heroi, itemHeroi, passarSob };
}
