/**
 * Tela Inicial Yumeiro + fidalGO TV.
 *
 * Mantém a barra superior flutuante (BarraTopo) e traz o layout completo do
 * Yumeiro (chips de filtro no topo, Hero Carrossel 3D centralizado com leque
 * de pôsteres, 5 cards inclinados de descoberta com selos Kanji dourados,
 * Top 10 numerado, Continue assistindo 16:9, Ao vivo agora + Eventos e todas
 * as prateleiras do Yumeiro combinadas com as listas do usuário fidalGO).
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Abertura } from '../components/AberturaFidalGo';
import { BarraTopo } from '../components/BarraTopo';
import { getCurrentProgram } from '../services/epgService';
import { carregarCatalogoYumeiro, type DadosCatalogoYumeiro, type ItemYumeiro } from '../services/yumeiroCatalogo';
import type { ItemDestaque } from '../services/vodService';
import type { Channel } from '../types/channel';
import { useCanais } from '../hooks/useCanais';
import { ROTULO_TIPO, useAbrirVod } from './compartilhado';
import type { DadosInicio } from './inicioDados';
import '../styles/yumeiro-home.css';

type FiltroHome = 'all' | 'live' | 'anime' | 'movie' | 'series' | 'drama';

const CHIPS: Array<{ id: FiltroHome; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'live', label: 'Ao Vivo' },
  { id: 'anime', label: 'Anime' },
  { id: 'movie', label: 'Filmes' },
  { id: 'series', label: 'Séries' },
  { id: 'drama', label: 'Doramas' },
];

const chaveVod = (i: ItemDestaque) => `${i.tipo}-${i.tmdbId ?? ''}-${i.titulo}-${i.ano}`;

export function InicioYumeiro({ dados }: { dados: DadosInicio }) {
  const navigate = useNavigate();
  const abrirVod = useAbrirVod();
  const canais = useCanais();
  const { andamento, noAr, favCanais, vodFav, filas } = dados;

  const [filtro, setFiltro] = useState<FiltroHome>('all');
  const [yumeiro, setYumeiro] = useState<DadosCatalogoYumeiro | null>(null);
  const [heroIdx, setHeroIdx] = useState(0);

  useEffect(() => {
    let ativo = true;
    void carregarCatalogoYumeiro().then((res) => {
      if (ativo) setYumeiro(res);
    });
    return () => { ativo = false; };
  }, []);

  // Itens do Hero combinando Yumeiro + lista fidalGO, filtrados pelo chip ativo
  const heroLista = useMemo<Array<ItemDestaque & { nota?: number; fundo?: string; origem?: string }>>(() => {
    const yuItens: Array<ItemDestaque & { nota?: number; fundo?: string; origem?: string }> = [];
    if (yumeiro) {
      if (filtro === 'anime') {
        yuItens.push(...(yumeiro.filas.find((f) => f.id === 'yu-anime')?.itens ?? []));
      } else if (filtro === 'movie') {
        yuItens.push(...(yumeiro.filas.find((f) => f.id === 'yu-movies')?.itens ?? []));
      } else if (filtro === 'series') {
        yuItens.push(...(yumeiro.filas.find((f) => f.id === 'yu-series')?.itens ?? []));
      } else if (filtro === 'drama') {
        yuItens.push(...(yumeiro.filas.find((f) => f.id === 'yu-drama')?.itens ?? []));
      } else {
        yuItens.push(...yumeiro.hero);
      }
    }
    const fidalgoFallback = filas.flatMap((f) => f.itens).filter((i) => i.capa);
    const merged = [...yuItens, ...fidalgoFallback];
    const seen = new Set<string>();
    const out: Array<ItemDestaque & { nota?: number; fundo?: string; origem?: string }> = [];
    for (const item of merged) {
      const k = item.titulo.toLowerCase();
      if (seen.has(k) || !item.capa) continue;
      seen.add(k);
      out.push(item);
      if (out.length >= 6) break;
    }
    return out;
  }, [yumeiro, filas, filtro]);

  useEffect(() => {
    setHeroIdx(0);
  }, [filtro]);

  useEffect(() => {
    if (heroLista.length <= 1) return;
    const id = window.setInterval(() => {
      setHeroIdx((i) => (i + 1) % heroLista.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, [heroLista.length]);

  const atual = heroLista[heroIdx] ?? heroLista[0] ?? null;
  const anterior = heroLista.length > 1 ? heroLista[(heroIdx - 1 + heroLista.length) % heroLista.length] : null;
  const proximo = heroLista.length > 1 ? heroLista[(heroIdx + 1) % heroLista.length] : null;

  // Canais ao vivo: usa EPG se disponível, senão mostra os primeiros canais BR/fidalGO
  const canaisAoVivo = useMemo(() => {
    if (noAr.length > 0) return noAr;
    return canais.slice(0, 20).map((canal) => ({
      canal,
      titulo: canal.category || 'Transmissão ao vivo',
      progresso: 0,
    }));
  }, [noAr, canais]);

  // 5 Cards inclinados com Kanji (iguais à tela inicial do Yumeiro)
  const discoverCards = useMemo(() => {
    const capas = [
      heroLista[1]?.capa || yumeiro?.filas[2]?.itens[0]?.capa || '',
      heroLista[2]?.capa || yumeiro?.filas[1]?.itens[0]?.capa || '',
      heroLista[3]?.capa || yumeiro?.filas[3]?.itens[0]?.capa || '',
      heroLista[4]?.capa || yumeiro?.filas[4]?.itens[0]?.capa || '',
      heroLista[5]?.capa || yumeiro?.filas[5]?.itens[0]?.capa || '',
    ];
    return [
      { id: 'generos', kanji: '類', titulo: 'Gêneros', capa: capas[0], rota: '/movies' },
      { id: 'aovivo', kanji: '生', titulo: 'Ao vivo agora', capa: capas[1], rota: '/tv' },
      { id: 'esportes', kanji: '配', titulo: 'Esportes & Eventos', capa: capas[2], rota: '/eventos' },
      { id: 'gosta', kanji: '好', titulo: 'Se você gosta', capa: capas[3], rota: '/favoritos' },
      { id: 'descobrir', kanji: '探', titulo: 'Descobrir', capa: capas[4], rota: '/busca' },
    ];
  }, [heroLista, yumeiro]);

  const filasYumeiroVisiveis = useMemo(() => {
    if (!yumeiro) return [];
    if (filtro === 'live') return [];
    if (filtro === 'all') return yumeiro.filas;
    return yumeiro.filas.filter((f) => f.filtro === filtro);
  }, [yumeiro, filtro]);

  const filasFidalgoVisiveis = useMemo(() => {
    if (filtro === 'live') return [];
    if (filtro === 'all') return filas;
    const mapaTipo: Record<Exclude<FiltroHome, 'all' | 'live'>, string> = {
      movie: 'f',
      series: 's',
      anime: 'a',
      drama: 'd',
    };
    const alvo = mapaTipo[filtro];
    return filas
      .map((f) => ({ ...f, itens: f.itens.filter((i) => i.tipo === alvo) }))
      .filter((f) => f.itens.length > 0);
  }, [filas, filtro]);

  const abrirCanal = (c: Channel) => navigate(`/tv/${c.id}`);

  return (
    <div className="yu-home">
      <Abertura />
      <BarraTopo />

      <div className="yu-home-inner">
        {/* Chips de filtro no topo (igual Yumeiro) */}
        <div className="yu-filter-bar" role="tablist" aria-label="Filtrar início">
          {CHIPS.map((c) => (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={filtro === c.id}
              className={`yu-chip${filtro === c.id ? ' ativo' : ''}`}
              onClick={() => setFiltro(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Hero Carrossel 3D Centralizado (Yumeiro Fan Stack) */}
        {atual && (
          <section className="yu-hero" aria-label="Destaque principal">
            <div
              className="yu-hero-bg"
              style={{ backgroundImage: `url(${atual.fundo || atual.capa})` }}
            />
            <div className="yu-hero-scrim" />

            <div className="yu-hero-fan">
              {anterior && (
                <button
                  type="button"
                  className="yu-fan-card left"
                  onClick={() => setHeroIdx((heroIdx - 1 + heroLista.length) % heroLista.length)}
                  aria-label={`Anterior: ${anterior.titulo}`}
                >
                  <img src={anterior.capa} alt={anterior.titulo} loading="eager" />
                </button>
              )}
              <button
                type="button"
                className="yu-fan-card center"
                onClick={() => abrirVod(atual)}
                aria-label={`Abrir ${atual.titulo}`}
              >
                <img src={atual.capa} alt={atual.titulo} loading="eager" />
              </button>
              {proximo && (
                <button
                  type="button"
                  className="yu-fan-card right"
                  onClick={() => setHeroIdx((heroIdx + 1) % heroLista.length)}
                  aria-label={`Próximo: ${proximo.titulo}`}
                >
                  <img src={proximo.capa} alt={proximo.titulo} loading="eager" />
                </button>
              )}
            </div>

            <div className="yu-hero-info">
              <span className="yu-hero-kicker">DESTAQUE</span>
              <h1 className="yu-hero-title">{atual.titulo}</h1>
              <p className="yu-hero-meta">
                {ROTULO_TIPO[atual.tipo] ?? 'Título'}
                {atual.nota ? <> · <span className="star">★ {atual.nota.toFixed(1)}</span></> : null}
                {atual.ano ? ` · ${atual.ano}` : ''}
                {atual.origem ? ` · ${atual.origem}` : ' · fidalGO'}
              </p>

              <div className="yu-hero-actions">
                <button
                  type="button"
                  className="yu-btn-gold"
                  onClick={() => abrirVod(atual)}
                >
                  <span>ⓘ</span> Ver detalhes
                </button>
                <button
                  type="button"
                  className="yu-btn-glass"
                  onClick={() => navigate('/tv')}
                >
                  TV ao vivo
                </button>
              </div>
            </div>

            {heroLista.length > 1 && (
              <div className="yu-hero-dots" aria-label="Slides em destaque">
                {heroLista.map((item, i) => (
                  <button
                    key={chaveVod(item)}
                    type="button"
                    className={`yu-dot${i === heroIdx ? ' ativo' : ''}`}
                    onClick={() => setHeroIdx(i)}
                    aria-label={`Ir para ${item.titulo}`}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {/* 5 Cards Inclinados de Descoberta com Kanji (Assinatura Yumeiro) */}
        <section className="yu-discover-row" aria-label="Explorar rápido">
          {discoverCards.map((card) => (
            <button
              key={card.id}
              type="button"
              className="yu-discover-card"
              onClick={() => navigate(card.rota)}
            >
              {card.capa && <img src={card.capa} alt={card.titulo} loading="lazy" />}
              <div className="yu-discover-scrim" />
              <span className="yu-kanji-badge tl" aria-hidden="true">{card.kanji}</span>
              <span className="yu-discover-label">{card.titulo}</span>
              <span className="yu-kanji-badge br" aria-hidden="true">{card.kanji}</span>
            </button>
          ))}
        </section>

        {/* Continue assistindo (Landscape 16:9 com barra dourada) */}
        {andamento.length > 0 && filtro !== 'live' && (
          <section className="yu-section">
            <div className="yu-section-head">
              <h2>Continue assistindo</h2>
            </div>
            <div className="yu-row">
              {andamento.map((a) => (
                <button
                  key={a.origem.titulo}
                  type="button"
                  className="yu-continue-card"
                  onClick={() => abrirVod(a.origem)}
                >
                  <div className="yu-continue-thumb">
                    {a.origem.capa && <img src={a.origem.capa} alt={a.origem.titulo} loading="lazy" />}
                    <span className="yu-continue-play" aria-hidden="true">▶</span>
                    <div className="yu-progress-track">
                      <div className="yu-progress-fill" style={{ width: `${Math.round(a.fracao * 100)}%` }} />
                    </div>
                  </div>
                  <span className="yu-poster-title">{a.origem.titulo}</span>
                  <span className="yu-poster-sub">{a.rotulo}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Ao vivo agora (Canais fidalGO + iptv-com + Yumeiro) */}
        {canaisAoVivo.length > 0 && (filtro === 'all' || filtro === 'live') && (
          <section className="yu-section">
            <div className="yu-section-head">
              <h2>
                Ao vivo agora
                <span className="yu-section-tag live">fidalGO + Yumeiro</span>
              </h2>
              <button type="button" className="yu-see-all" onClick={() => navigate('/tv')}>
                Ver todos ({canais.length}) →
              </button>
            </div>
            <div className="yu-row">
              {canaisAoVivo.slice(0, 24).map(({ canal, titulo }) => (
                <button
                  key={canal.id}
                  type="button"
                  className="yu-live-card"
                  onClick={() => abrirCanal(canal)}
                >
                  <div className="yu-live-logo">
                    {canal.logo ? (
                      <img src={canal.logo} alt={canal.name} loading="lazy" />
                    ) : (
                      <span>{canal.name.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>
                  <div className="yu-live-meta">
                    <span className="yu-live-pill">● AO VIVO</span>
                    <span className="yu-live-name">{canal.name}</span>
                    <span className="yu-live-prog">{titulo}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Top 10 em Alta (Números contornados grandes do Yumeiro) */}
        {yumeiro && yumeiro.top10.length > 0 && filtro === 'all' && (
          <section className="yu-section">
            <div className="yu-section-head">
              <h2>
                Top 10 Hoje
                <span className="yu-section-tag">Yumeiro</span>
              </h2>
            </div>
            <div className="yu-row">
              {yumeiro.top10.map((item, idx) => (
                <button
                  key={`top10-${chaveVod(item)}`}
                  type="button"
                  className="yu-top10-item"
                  onClick={() => abrirVod(item)}
                  aria-label={`Top ${idx + 1}: ${item.titulo}`}
                >
                  <span className="yu-top10-rank" aria-hidden="true">{idx + 1}</span>
                  <div className="yu-top10-poster">
                    <img src={item.capa} alt={item.titulo} loading="lazy" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Canais favoritos */}
        {favCanais.length > 0 && (filtro === 'all' || filtro === 'live') && (
          <section className="yu-section">
            <div className="yu-section-head">
              <h2>Canais favoritos</h2>
              <button type="button" className="yu-see-all" onClick={() => navigate('/favoritos')}>
                Ver todos →
              </button>
            </div>
            <div className="yu-row">
              {favCanais.map((c) => (
                <button key={c.id} type="button" className="yu-live-card" onClick={() => abrirCanal(c)}>
                  <div className="yu-live-logo">
                    {c.logo ? <img src={c.logo} alt={c.name} loading="lazy" /> : <span>{c.name.slice(0, 2).toUpperCase()}</span>}
                  </div>
                  <div className="yu-live-meta">
                    <span className="yu-live-name">{c.name}</span>
                    <span className="yu-live-prog">{getCurrentProgram(c.id)?.current?.title ?? c.category}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Prateleiras do Catálogo Yumeiro */}
        {filasYumeiroVisiveis.map((fila) => (
          <section key={fila.id} className="yu-section">
            <div className="yu-section-head">
              <h2>
                {fila.titulo}
                <span className="yu-section-tag">Yumeiro</span>
              </h2>
              <button type="button" className="yu-see-all" onClick={() => navigate('/movies')}>
                Explorar →
              </button>
            </div>
            <div className="yu-row">
              {fila.itens.map((item: ItemYumeiro) => (
                <button
                  key={`${fila.id}-${chaveVod(item)}`}
                  type="button"
                  className="yu-poster-card"
                  onClick={() => abrirVod(item)}
                >
                  <div className="yu-poster-thumb">
                    <img src={item.capa} alt={item.titulo} loading="lazy" />
                    {item.nota && <span className="yu-poster-badge">★ {item.nota.toFixed(1)}</span>}
                  </div>
                  <span className="yu-poster-title">{item.titulo}</span>
                  <span className="yu-poster-sub">
                    {ROTULO_TIPO[item.tipo] ?? 'Título'}{item.ano ? ` · ${item.ano}` : ''}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ))}

        {/* Filmes e séries favoritos do usuário */}
        {vodFav.length > 0 && filtro !== 'live' && (
          <section className="yu-section">
            <div className="yu-section-head">
              <h2>Seus favoritos</h2>
              <button type="button" className="yu-see-all" onClick={() => navigate('/favoritos')}>
                Ver todos →
              </button>
            </div>
            <div className="yu-row">
              {vodFav.slice(0, 20).map((item) => (
                <button
                  key={`fav-${chaveVod(item)}`}
                  type="button"
                  className="yu-poster-card"
                  onClick={() => abrirVod(item)}
                >
                  <div className="yu-poster-thumb">
                    {item.capa && <img src={item.capa} alt={item.titulo} loading="lazy" />}
                  </div>
                  <span className="yu-poster-title">{item.titulo}</span>
                  <span className="yu-poster-sub">♥ {ROTULO_TIPO[item.tipo] ?? 'Favorito'}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Fileiras da lista própria fidalGO */}
        {filasFidalgoVisiveis.map((fila) => (
          <section key={`fg-${fila.titulo}`} className="yu-section">
            <div className="yu-section-head">
              <h2>
                {fila.titulo}
                <span className="yu-section-tag">fidalGO</span>
              </h2>
              <button type="button" className="yu-see-all" onClick={() => navigate('/movies')}>
                Abrir On Demand →
              </button>
            </div>
            <div className="yu-row">
              {fila.itens.map((item) => (
                <button
                  key={`fg-${fila.titulo}-${chaveVod(item)}`}
                  type="button"
                  className="yu-poster-card"
                  onClick={() => abrirVod(item)}
                >
                  <div className="yu-poster-thumb">
                    {item.capa && <img src={item.capa} alt={item.titulo} loading="lazy" />}
                  </div>
                  <span className="yu-poster-title">{item.titulo}</span>
                  <span className="yu-poster-sub">{item.ano || ROTULO_TIPO[item.tipo]}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
