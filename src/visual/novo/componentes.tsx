/**
 * Peças das telas do visual novo: fundo de cinema, destaque, fileira com
 * setas, pôster, cartão de canal e aviso de vazio.
 *
 * Baseado na edição TV do IPTVnator (libs/tv/ui/src: backdrop.tsx, hero.tsx,
 * horizontal-rail.tsx, components.tsx, channel-card.tsx).
 * MIT License, Copyright (c) 2019-2026 4gray — ver LICENCA-IPTVNATOR.txt.
 * Adaptado para React, português e os dados do FidalGO.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import './componentes.css';

// ------------------------------------------------------------------
// Fundo de cinema: a imagem do título atrás do topo da tela.
// ------------------------------------------------------------------

export const FundoCinema = memo(function FundoCinema({ imagem }: { imagem?: string | null }) {
  const [falhou, setFalhou] = useState<string | null>(null);
  const mostrar = imagem && falhou !== imagem;
  return (
    <div className="vn-fundo" aria-hidden="true">
      {mostrar && (
        <img key={imagem} src={imagem} alt="" referrerPolicy="no-referrer" onError={() => setFalhou(imagem)} />
      )}
      <div className="vn-fundo-veu" />
    </div>
  );
});

// ------------------------------------------------------------------
// Destaque do alto.
// ------------------------------------------------------------------

export interface Botao { rotulo: string; aoClicar: () => void; principal?: boolean }

export const DestaqueTopo = memo(function DestaqueTopo({ chamada, titulo, linha, texto, botoes }: {
  /** Linha pequena em verde acima do título ("SEU PRÓPRIO CINEMA"). */
  chamada: string;
  titulo: string;
  /** Linha discreta embaixo do título (tipo, ano, nota, gêneros). */
  linha?: string;
  texto?: string;
  botoes?: Botao[];
}) {
  return (
    <section className="vn-destaque" aria-label="Título em destaque">
      <div className="vn-destaque-texto">
        <span className="vn-chamada">{chamada}</span>
        <h1>{titulo}</h1>
        {linha && <span className="vn-destaque-linha">{linha}</span>}
        {texto && <p>{texto}</p>}
        {!!botoes?.length && (
          <div className="vn-acoes">
            {botoes.map((b) => (
              <button
                key={b.rotulo}
                type="button"
                data-focusable="true"
                className={b.principal ? 'vn-botao principal' : 'vn-botao'}
                onClick={b.aoClicar}
              >
                {b.rotulo}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
});

// ------------------------------------------------------------------
// Fileira que corre para o lado, com setas só quando há o que rolar.
// ------------------------------------------------------------------

function Seta({ lado }: { lado: 'esq' | 'dir' }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={lado === 'esq' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  );
}

export const FileiraNova = memo(function FileiraNova({ titulo, children, aoVerTodos, rotuloVerTodos = 'Ver todos' }: {
  titulo: string;
  children: ReactNode;
  aoVerTodos?: () => void;
  rotuloVerTodos?: string;
}) {
  const trilho = useRef<HTMLDivElement>(null);
  const [bordas, setBordas] = useState({ sobra: false, esq: false, dir: false });

  const medir = useCallback(() => {
    const el = trilho.current;
    if (!el) return;
    const fim = el.scrollWidth - el.clientWidth;
    const prox = { sobra: fim > 1, esq: el.scrollLeft > 1, dir: el.scrollLeft < fim - 1 };
    setBordas((ant) => (ant.sobra === prox.sobra && ant.esq === prox.esq && ant.dir === prox.dir ? ant : prox));
  }, []);

  useLayoutEffect(() => { medir(); });
  useEffect(() => {
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [medir]);

  // Leva o primeiro cartão escondido daquele lado para a vista (e o foco a
  // ele, para o controle remoto continuar dali).
  const virar = (sentido: number) => {
    const el = trilho.current;
    if (!el) return;
    const limites = el.getBoundingClientRect();
    const cartoes = Array.prototype.slice.call(el.querySelectorAll('button:not(:disabled)')) as HTMLButtonElement[];
    const lista = sentido > 0 ? cartoes : cartoes.reverse();
    let alvo: HTMLButtonElement | null = null;
    for (const c of lista) {
      const r = c.getBoundingClientRect();
      if (sentido > 0 ? r.right > limites.right + 1 : r.left < limites.left - 1) { alvo = c; break; }
    }
    if (alvo) {
      alvo.focus({ preventScroll: true });
      alvo.scrollIntoView({ block: 'nearest', inline: sentido > 0 ? 'start' : 'end' });
    } else {
      el.scrollLeft += sentido * el.clientWidth;
    }
    medir();
  };

  return (
    <section className="vn-fileira">
      <header>
        <h2>{titulo}</h2>
        {aoVerTodos && (
          <button type="button" className="vn-ver-todos" data-focusable="true" onClick={aoVerTodos}>{rotuloVerTodos} →</button>
        )}
      </header>
      <div className="vn-fileira-corpo">
        <div className="vn-trilho" ref={trilho} onScroll={medir}>{children}</div>
        {bordas.sobra && (['esq', 'dir'] as const).map((lado) => (
          <button
            key={lado}
            type="button"
            className={`vn-seta ${lado}`}
            tabIndex={-1}
            disabled={lado === 'esq' ? !bordas.esq : !bordas.dir}
            aria-label={lado === 'esq' ? `Voltar: ${titulo}` : `Avançar: ${titulo}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => virar(lado === 'esq' ? -1 : 1)}
          >
            <Seta lado={lado} />
          </button>
        ))}
      </div>
    </section>
  );
});

// ------------------------------------------------------------------
// Pôster de filme/série.
// ------------------------------------------------------------------

export const PosterNovo = memo(function PosterNovo({ titulo, capa, etiqueta, linha, progresso, aoAbrir, aoFocar }: {
  titulo: string;
  capa?: string | null;
  /** Etiqueta sobre a capa: FILME, SÉRIE, ANIME, DORAMA. */
  etiqueta?: string;
  /** Linha discreta embaixo do título (ano, "Temporada 2 · Ep 3"). */
  linha?: string;
  /** 0 a 1: quanto já foi assistido. */
  progresso?: number;
  aoAbrir: () => void;
  aoFocar?: () => void;
}) {
  const [semImagem, setSemImagem] = useState(false);
  return (
    <button
      type="button"
      className="vn-poster"
      data-focusable="true"
      onClick={aoAbrir}
      onMouseEnter={aoFocar}
      onFocus={aoFocar}
      title={titulo}
    >
      <span className="vn-poster-arte">
        {capa && !semImagem && (
          <img src={capa} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setSemImagem(true)} />
        )}
        <span className="vn-poster-reserva">{titulo}</span>
        {etiqueta && <small>{etiqueta}</small>}
        {progresso != null && (
          <i className="vn-progresso"><b style={{ width: `${Math.max(2, Math.round(progresso * 100))}%` }} /></i>
        )}
      </span>
      <strong>{titulo}</strong>
      {linha && <span className="vn-apagado">{linha}</span>}
    </button>
  );
});

// ------------------------------------------------------------------
// Cartão de canal (logo, nome e o programa no ar).
// ------------------------------------------------------------------

export const CartaoCanalNovo = memo(function CartaoCanalNovo({ nome, logo, linha, aoVivo, progresso, aoAbrir }: {
  nome: string;
  logo?: string;
  linha?: string;
  aoVivo?: boolean;
  /** 0 a 100: andamento do programa no ar. */
  progresso?: number;
  aoAbrir: () => void;
}) {
  const [semLogo, setSemLogo] = useState(false);
  return (
    <button type="button" className="vn-canal" data-focusable="true" onClick={aoAbrir} title={nome}>
      <span className="vn-canal-logo">
        {logo && !semLogo
          ? <img src={logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setSemLogo(true)} />
          : <span aria-hidden="true">{nome.charAt(0)}</span>}
      </span>
      <span className="vn-canal-texto">
        <strong>{nome}</strong>
        {(aoVivo || linha) && (
          <small>
            {aoVivo && <em className="vn-ao-vivo">AO VIVO</em>}
            {linha}
          </small>
        )}
        {progresso != null && <i className="vn-progresso"><b style={{ width: `${Math.round(progresso)}%` }} /></i>}
      </span>
    </button>
  );
});

// ------------------------------------------------------------------
// Aviso de vazio (sem lista, sem nada para mostrar).
// ------------------------------------------------------------------

export function VazioNovo({ children }: { children: ReactNode }) {
  return <div className="vn-vazio" role="status">{children}</div>;
}
