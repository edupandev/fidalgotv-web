/**
 * Buscar unificado em TODAS as fontes do fidalGO TV:
 * - Canais ao vivo (fidalGO + iptv-com Brasil/Mundo + Xtream/Stalker, por nome ou categoria)
 * - Eventos Esportivos ao vivo e próximos jogos
 * - Filmes, Séries, Animes e Doramas (Acervo local + Arlesson + TMDB + Cinemeta/Addons Stremio + Nuvio)
 * - Rádios
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarraTopo } from '../components/BarraTopo';
import { CampoBusca, CartaoCapa, CartaoLargo, Fileira } from '../components/Telas';
import { useCanais } from '../hooks/useCanais';
import { useListas } from '../services/listas';
import {
  capaDaFicha, colecao, generos as lerGeneros, semAno,
  type Generos, type ItemDestaque, type SerieColecao,
} from '../services/vodService';
import { buscarEmTodasFontes, type ResultadoBuscaRemota } from '../services/buscaGlobal';
import { buscarJogos, type Jogo } from '../services/eventos';
import { baixar as baixarRadios, chave, locais as radiosLocais, type Radio } from '../services/radios';
import { ROTULO_TIPO, useAbrirVod } from './compartilhado';

const RECENTES = 'saimo-buscas-recentes';
const lerRecentes = (): string[] => {
  try {
    const l = JSON.parse(localStorage.getItem(RECENTES) || '[]');
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
};

type Filtro = 'todos' | 'canais' | 'eventos' | 'filmes' | 'series' | 'animes' | 'doramas' | 'radios';

const VAZIO_REMOTO: ResultadoBuscaRemota = { filmes: [], series: [], animes: [], doramas: [] };

export function Busca() {
  const navigate = useNavigate();
  const abrirVod = useAbrirVod();
  const canais = useCanais();
  const links = useListas();

  const [termo, setTermo] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [remoto, setRemoto] = useState<ResultadoBuscaRemota>(VAZIO_REMOTO);
  const [buscando, setBuscando] = useState(false);
  const [colecoes, setColecoes] = useState<{ animes: SerieColecao[]; doramas: SerieColecao[] } | null>(null);
  const [fichas, setFichas] = useState<Generos | null>(null);
  const [jogos, setJogos] = useState<Jogo[]>([]);
  const [radios, setRadios] = useState<Radio[]>(radiosLocais);
  const [recentes, setRecentes] = useState(lerRecentes);
  const t = termo.trim();

  // Carrega coleções locais, fichas, rádios e eventos em segundo plano
  useEffect(() => {
    void baixarRadios().then((r) => { if (r) setRadios(r); });
    if (!links.filmes) return;
    void lerGeneros().then(setFichas);
    void Promise.all([colecao('animes'), colecao('doramas')])
      .then(([animes, doramas]) => setColecoes({ animes, doramas }))
      .catch(() => {});
  }, [links.filmes]);

  useEffect(() => {
    if (!canais.length) return;
    let vivo = true;
    void buscarJogos(canais).then((lista) => {
      if (vivo && lista) setJogos(lista);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [canais]);

  // Busca remota unificada (VOD local + TMDB + Cinemeta/Addons + Nuvio Animes)
  useEffect(() => {
    if (t.length < 2) {
      setRemoto(VAZIO_REMOTO);
      setBuscando(false);
      return;
    }
    const ctrl = new AbortController();
    let vivo = true;
    setBuscando(true);
    const espera = window.setTimeout(() => {
      void buscarEmTodasFontes(t, Boolean(links.filmes), ctrl.signal)
        .then((res) => {
          if (vivo) {
            setRemoto(res);
            setBuscando(false);
          }
        })
        .catch(() => {
          if (vivo) setBuscando(false);
        });
    }, 240);
    return () => {
      vivo = false;
      ctrl.abort();
      window.clearTimeout(espera);
    };
  }, [t, links.filmes]);

  const guardar = (q: string) => {
    if (q.length < 2) return;
    const nova = [q, ...lerRecentes().filter((x) => x !== q)].slice(0, 8);
    localStorage.setItem(RECENTES, JSON.stringify(nova));
    setRecentes(nova);
  };

  const comCapa = (i: ItemDestaque) => i.capa || (fichas ? capaDaFicha(fichas, i.titulo, i.tipo !== 'f') ?? '' : '');

  const canaisAchados = useMemo(() => {
    if (t.length < 2) return [];
    const q = chave(t);
    return canais
      .filter((c) => chave(c.name).includes(q) || chave(c.category ?? '').includes(q))
      .slice(0, 48);
  }, [t, canais]);

  const eventosAchados = useMemo(() => {
    if (t.length < 2) return [];
    const q = chave(t);
    return jogos
      .filter((j) =>
        chave(j.casa).includes(q) ||
        chave(j.fora).includes(q) ||
        chave(j.liga).includes(q) ||
        chave(j.canal.name).includes(q),
      )
      .slice(0, 24);
  }, [t, jogos]);

  const radiosAchadas = useMemo(() => {
    if (t.length < 2) return [];
    const q = chave(t);
    return radios.filter((r) => chave(r.nome).includes(q)).slice(0, 24);
  }, [t, radios]);

  const colecaoMesclada = useMemo(() => {
    const q = t.length >= 2 ? chave(t) : '';
    const mesclar = (remotos: ItemDestaque[], locais: SerieColecao[], tipo: string): ItemDestaque[] => {
      const mapa = new Map<string, ItemDestaque>();
      for (const item of remotos) {
        mapa.set(chave(semAno(item.titulo)), item);
      }
      if (q) {
        for (const s of locais) {
          if (!chave(s.titulo).includes(q)) continue;
          const k = chave(semAno(s.titulo));
          if (!mapa.has(k)) {
            mapa.set(k, { tipo, titulo: s.titulo, letra: '', ano: s.ano, capa: '' });
          }
        }
      }
      return Array.from(mapa.values()).slice(0, 48);
    };
    return {
      animes: mesclar(remoto.animes, colecoes?.animes ?? [], 'a'),
      doramas: mesclar(remoto.doramas, colecoes?.doramas ?? [], 'd'),
    };
  }, [t, remoto.animes, remoto.doramas, colecoes]);

  const filmes = t.length >= 2 ? remoto.filmes : [];
  const series = t.length >= 2 ? remoto.series : [];
  const animes = t.length >= 2 ? colecaoMesclada.animes : [];
  const doramas = t.length >= 2 ? colecaoMesclada.doramas : [];

  const totalGeral =
    canaisAchados.length +
    eventosAchados.length +
    filmes.length +
    series.length +
    animes.length +
    doramas.length +
    radiosAchadas.length;

  const nada = t.length >= 2 && !buscando && totalGeral === 0;
  const mostrar = (cat: Exclude<Filtro, 'todos'>) => filtro === 'todos' || filtro === cat;

  const grade = (titulo: string, itens: ItemDestaque[]) =>
    itens.length > 0 && (
      <Fileira titulo={`${titulo} (${itens.length})`}>
        {itens.map((i) => (
          <CartaoCapa
            key={`${i.tipo}-${i.titulo}-${i.ano}-${i.tmdbId ?? i.imdbId ?? ''}`}
            titulo={semAno(i.titulo)}
            capa={comCapa(i)}
            rotulo={i.ano || ROTULO_TIPO[i.tipo]}
            aoAbrir={() => {
              guardar(t);
              abrirVod({ ...i, capa: comCapa(i) });
            }}
          />
        ))}
      </Fileira>
    );

  return (
    <div className="tela tela-com-barra">
      <BarraTopo />
      <div className="tela-miolo" style={{ maxWidth: 820, margin: '0 auto' }}>
        <h1 className="tela-titulo">Buscar em todas as fontes</h1>
        <CampoBusca
          valor={termo}
          aoMudar={setTermo}
          placeholder="Canais, esportes, filmes, séries, animes, doramas, addons e rádios…"
          autoFocus
        />

        {t.length >= 2 && (
          <div className="busca-filtros" role="tablist" aria-label="Filtrar resultados">
            {(
              [
                ['todos', `Todos (${totalGeral})`],
                ['canais', `Canais (${canaisAchados.length})`],
                ['eventos', `Esportes (${eventosAchados.length})`],
                ['filmes', `Filmes (${filmes.length})`],
                ['series', `Séries (${series.length})`],
                ['animes', `Animes (${animes.length})`],
                ['doramas', `Doramas (${doramas.length})`],
                ['radios', `Rádios (${radiosAchadas.length})`],
              ] as [Filtro, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filtro === id}
                className={`busca-filtro-pill${filtro === id ? ' ativo' : ''}`}
                onClick={() => setFiltro(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {buscando && (
          <p className="busca-status">Buscando em canais, eventos, acervo VOD, TMDB e addons Stremio…</p>
        )}

        {!t && recentes.length > 0 && (
          <>
            <h2 className="grade-titulo">Buscas recentes</h2>
            <div className="pilulas">
              {recentes.map((r) => <button key={r} onClick={() => setTermo(r)}>{r}</button>)}
              <button onClick={() => { localStorage.removeItem(RECENTES); setRecentes([]); }}>Limpar</button>
            </div>
          </>
        )}

        {nada && (
          <div className="tela-vazio">
            <h2>Nada encontrado</h2>
            <p>Nenhum resultado para “{t}” em canais, eventos, filmes, séries, animes ou addons.</p>
          </div>
        )}
      </div>

      {mostrar('canais') && canaisAchados.length > 0 && (
        <Fileira titulo={`Canais ao vivo (${canaisAchados.length})`}>
          {canaisAchados.map((c) => (
            <CartaoLargo
              key={c.id}
              titulo={c.name}
              logo={c.logo}
              linha={c.category}
              aoAbrir={() => { guardar(t); navigate(`/tv/${c.id}`); }}
            />
          ))}
        </Fileira>
      )}

      {mostrar('eventos') && eventosAchados.length > 0 && (
        <Fileira titulo={`Eventos esportivos (${eventosAchados.length})`}>
          {eventosAchados.map((j) => (
            <CartaoLargo
              key={`${j.casa}-${j.fora}-${j.inicio}`}
              titulo={`${j.casa} x ${j.fora}`}
              logo={j.casaLogo || j.ligaLogo || j.canal.logo}
              linha={`${j.liga || 'Ao vivo'} · ${j.canal.name}${j.placar ? ` · ${j.placar}` : ''}`}
              aoAbrir={() => { guardar(t); navigate(`/tv/${j.canal.id}`); }}
            />
          ))}
        </Fileira>
      )}

      {mostrar('filmes') && grade('Filmes', filmes)}
      {mostrar('series') && grade('Séries', series)}
      {mostrar('animes') && grade('Animes', animes)}
      {mostrar('doramas') && grade('Doramas', doramas)}

      {mostrar('radios') && radiosAchadas.length > 0 && (
        <Fileira titulo={`Rádios (${radiosAchadas.length})`}>
          {radiosAchadas.map((r) => (
            <CartaoLargo
              key={r.url}
              titulo={r.nome}
              logo={r.logo}
              linha="Rádio ao vivo"
              aoAbrir={() => { guardar(t); navigate('/radios'); }}
            />
          ))}
        </Fileira>
      )}
    </div>
  );
}
