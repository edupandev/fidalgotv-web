/**
 * Menu lateral do visual novo — no lugar da barra do topo quando a chave
 * Ajustes > Visual está ligada.
 *
 * Desenho baseado na edição TV do IPTVnator (libs/tv/feature/src/app.tsx e
 * libs/tv/ui/src/icon.tsx). MIT License, Copyright (c) 2019-2026 4gray —
 * ver LICENCA-IPTVNATOR.txt. Nome e marca são do FidalGO.
 *
 * Mantém o que a barra antiga fazia: as mesmas seções (menos itens na TV),
 * os 20 cliques na marca que pedem o PIN do modo adulto, a rádio tocando e o
 * relógio. Na tela do player (/tv) o menu flutua e some sozinho, como a
 * barra antiga; o foco do controle remoto entrando nele o mostra de novo.
 */
import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAdultMode } from '../../contexts/adultoContexto';
import { assinar, atual as atualRadio, parar as pararRadio } from '../../services/radioPlayer';
import { ehTv } from '../../plataforma/tv';
import { definirTemaClaro, useTemaClaro } from '../preferencia';
import './tema.css';
import './menu-lateral.css';

/** Traços dos ícones da edição TV (24×24, linha 1.6) e alguns próprios do FidalGO no mesmo estilo. */
const TRACOS: Record<string, string> = {
  inicio: 'M3 11 12 3 21 11 M5 10v11h5v-7h4v7h5V10',
  aovivo: 'M3 5h18v14H3z M8 22h8 M8 2l4 3 4-3',
  filmes: 'M3 4h18v17H3z M3 9h18 M7 4l3 5 M14 4l3 5',
  series: 'M3 3h8v8H3z M14 3h7v8h-7z M3 14h8v7H3z M14 14h7v7h-7z',
  favoritos: 'M12 21S2 15 2 8a5 5 0 0 1 10-1A5 5 0 0 1 22 8c0 7-10 13-10 13z',
  busca: 'M16 16l6 6 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  ajustes: 'M4 5h16 M4 12h16 M4 19h16 M8 2v6 M16 9v6 M9 16v6',
  eventos: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7l4 3-1.5 5h-5L8 10z',
  animacoes: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z',
  animes: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M9 10h.01 M15 10h.01 M8.5 15c2 1.5 5 1.5 7 0',
  doramas: 'M12 20s-7-4.4-9-8.4A5 5 0 0 1 12 7a5 5 0 0 1 9 4.6c-2 4-9 8.4-9 8.4z',
  radios: 'M3 9h18v12H3z M15 15m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0 M6 13h3 M6 17h3 M5 9l11-5',
  addons: 'M12 2v4 M12 18v4 M2 12h4 M18 12h4 M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  app: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
};

function Icone({ nome }: { nome: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRACOS[nome] ?? TRACOS.inicio} />
    </svg>
  );
}

interface Item { rota: string; rotulo: string; icone: string; prefixos?: string[] }

const ITENS: Item[] = [
  { rota: '/', rotulo: 'Início', icone: 'inicio' },
  { rota: '/tv', rotulo: 'TV ao vivo', icone: 'aovivo', prefixos: ['/tv/'] },
  { rota: '/eventos', rotulo: 'Eventos', icone: 'eventos' },
  { rota: '/filmes', rotulo: 'Filmes', icone: 'filmes', prefixos: ['/movies'] },
  { rota: '/series', rotulo: 'Séries', icone: 'series' },
  { rota: '/animacoes', rotulo: 'Animações', icone: 'animacoes' },
  { rota: '/animes', rotulo: 'Animes', icone: 'animes' },
  { rota: '/doramas', rotulo: 'Doramas', icone: 'doramas' },
  { rota: '/favoritos', rotulo: 'Favoritos', icone: 'favoritos' },
  { rota: '/radios', rotulo: 'Rádios', icone: 'radios' },
  { rota: '/busca', rotulo: 'Buscar', icone: 'busca' },
  { rota: '/addons', rotulo: 'Addons', icone: 'addons' },
  { rota: '/app', rotulo: 'Baixar app', icone: 'app' },
  { rota: '/ajustes', rotulo: 'Ajustes', icone: 'ajustes' },
];

/** Na TV, as mesmas seções da barra antiga da TV, mais Ajustes. */
const ITENS_TV = ITENS.filter((i) => ['/', '/tv', '/filmes', '/series', '/favoritos', '/busca', '/ajustes'].indexOf(i.rota) >= 0);

const ativo = (i: Item, caminho: string) =>
  caminho === i.rota || (i.prefixos ? i.prefixos.some((p) => caminho.indexOf(p) === 0) : false);

const relogio = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function ehDispositivoTv(): boolean {
  if (import.meta.env.VITE_TV === '1') return true;
  if (typeof window !== 'undefined' && (window as unknown as { __SAIMO_TV__?: boolean }).__SAIMO_TV__) return true;
  if (ehTv()) return true;
  if (typeof document === 'undefined') return false;
  const html = document.documentElement.classList;
  return html.contains('modo-tv') || html.contains('fidalgo-tv') || !!document.body?.classList.contains('modo-tv');
}

interface Props {
  /** `false` esconde o menu de vez (o player em tela cheia). */
  visible?: boolean;
  /** Flutua e some sozinho. Sem valor: só na tela do player (/tv). */
  autoHide?: boolean;
}

export const MenuLateral = memo(function MenuLateral({ visible, autoHide }: Props) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isAdultUnlocked, unlockAdult, lockAdult } = useAdultMode();
  const radio = useSyncExternalStore(assinar, atualRadio);
  const [hora, setHora] = useState(relogio);
  const [cliques, setCliques] = useState(0);
  const [pedePin, setPedePin] = useState(false);
  const [pin, setPin] = useState('');
  const zerar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [itens] = useState(() => (ehDispositivoTv() ? ITENS_TV : ITENS));
  const claro = useTemaClaro();

  const flutuante = autoHide ?? pathname.indexOf('/tv') === 0;
  const [mouseNaBorda, setMouseNaBorda] = useState(false);
  const mouseNaBordaRef = useRef(false);
  const [focoDentro, setFocoDentro] = useState(false);
  const [mouseDentro, setMouseDentro] = useState(false);
  const [gavetaMobile, setGavetaMobile] = useState(false);
  const mostrar = visible !== false && (!flutuante || mouseNaBorda || focoDentro || pedePin);
  // Estilo Yumeiro TvNavRail: trilho fino (84px) por padrão em todas as telas, expandindo (248px) por cima ao passar o mouse ou focar.
  const recolhido = !flutuante;
  const aberto = mouseDentro || focoDentro || pedePin;

  useEffect(() => {
    const id = window.setInterval(() => setHora(relogio()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  // O corpo da página só abre espaço para o menu enquanto ele está fixo na
  // tela. Tela sem menu (player em modo teatro, filme tocando) não fica com
  // a faixa vazia à esquerda.
  useEffect(() => {
    const html = document.documentElement.classList;
    html.toggle('vn-com-menu', !flutuante && visible !== false);
    // Recolhido, o recuo da página é só o do trilho de ícones.
    html.toggle('vn-menu-recolhido', recolhido && visible !== false);
    return () => { html.remove('vn-com-menu'); html.remove('vn-menu-recolhido'); };
  }, [flutuante, visible, recolhido]);

  // Flutuante: aparece com o mouse na borda esquerda, some quando ele se afasta.
  useEffect(() => {
    // Fixo, o menu aparece sempre: o estado do mouse só importa flutuando.
    if (!flutuante) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const mover = (e: MouseEvent) => {
      const largura = document.querySelector<HTMLElement>('.vn-menu')?.offsetWidth ?? 230;
      if (e.clientX <= 24 || (e.clientX <= largura && mouseNaBordaRef.current)) {
        if (timer) { clearTimeout(timer); timer = null; }
        mouseNaBordaRef.current = true;
        setMouseNaBorda(true);
      } else if (!timer) {
        timer = setTimeout(() => { mouseNaBordaRef.current = false; setMouseNaBorda(false); timer = null; }, 300);
      }
    };
    window.addEventListener('mousemove', mover, { passive: true });
    return () => {
      window.removeEventListener('mousemove', mover);
      if (timer) clearTimeout(timer);
      mouseNaBordaRef.current = false;
      setMouseNaBorda(false);
    };
  }, [flutuante]);

  const aoClicarMarca = () => {
    navigate('/');
    if (isAdultUnlocked) { lockAdult(); return; }
    if (zerar.current) clearTimeout(zerar.current);
    const n = cliques + 1;
    setCliques(n);
    if (n >= 20) { setPedePin(true); setCliques(0); }
    zerar.current = setTimeout(() => setCliques(0), 3000);
  };

  const enviarPin = () => {
    if (pin === '0000') { unlockAdult(); setPedePin(false); }
    setPin('');
  };

  useEffect(() => {
    setGavetaMobile(false);
  }, [pathname]);

  return (
    <>
      {visible !== false && !flutuante && (
        <header className="vn-topo-mobile" aria-label="Topo fidalGO TV">
          <button
            type="button"
            className="vn-topo-mobile-menu"
            aria-label="Abrir menu completo"
            onClick={() => setGavetaMobile((v) => !v)}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <button type="button" className="vn-topo-mobile-marca" onClick={aoClicarMarca}>
            <span>fidal</span><b>GO</b> <small>TV</small>
          </button>
          <div className="vn-topo-mobile-acoes">
            <button type="button" aria-label="Buscar" onClick={() => navigate('/busca')}>
              <Icone nome="busca" />
            </button>
            <button type="button" aria-label="Ajustes" onClick={() => navigate('/ajustes')}>
              <Icone nome="ajustes" />
            </button>
          </div>
        </header>
      )}
      {gavetaMobile && (
        <div
          className="vn-backdrop-mobile"
          aria-hidden="true"
          onClick={() => setGavetaMobile(false)}
        />
      )}
      <aside
        className={`vn-menu${flutuante ? ' flutuante' : ''}${mostrar ? ' visivel' : ''}${recolhido ? ' recolhido' : ''}${recolhido && aberto ? ' aberto' : ''}${gavetaMobile ? ' aberto-mobile' : ''}`}
        hidden={visible === false}
        aria-label="Menu principal"
        onFocus={() => setFocoDentro(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocoDentro(false); }}
        onMouseEnter={() => setMouseDentro(true)}
        onMouseLeave={() => setMouseDentro(false)}
      >
        <button type="button" className="vn-marca" onClick={aoClicarMarca} aria-label="fidalGO — início">
          <span className="yu-logo-tile" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="22" height="22" fill="none">
              <path d="M21.5 6.5A9.5 9.5 0 1 0 25.5 21 7.8 7.8 0 0 1 21.5 6.5Z" fill="currentColor" />
              <circle cx="23.5" cy="9.5" r="1.8" fill="#FFF3D1" />
            </svg>
          </span>
          <span className="yu-marca-texto">
            <span className="vn-marca-fidal">fidal</span><b>GO</b>
            {isAdultUnlocked && <em>+18</em>}
          </span>
        </button>

        <nav aria-label="Seções">
          {itens.map((i) => (
            <button
              key={i.rota}
              type="button"
              data-focusable="true"
              title={recolhido ? i.rotulo : undefined}
              aria-current={ativo(i, pathname) ? 'page' : undefined}
              onClick={(e) => {
                setGavetaMobile(false);
                navigate(i.rota);
                (e.currentTarget as HTMLElement).blur();
              }}
            >
              <span className="vn-icone"><Icone nome={i.icone} /></span>
              <span className="vn-rotulo">{i.rotulo}</span>
            </button>
          ))}
        </nav>

        <div className="vn-rodape">
          <button
            type="button"
            className="vn-tema"
            data-focusable="true"
            onClick={() => definirTemaClaro(!claro)}
            aria-label={claro ? 'Mudar para o tema escuro' : 'Mudar para o tema claro'}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {claro
                ? <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                : <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z M12 1v2 M12 21v2 M4.2 4.2l1.4 1.4 M18.4 18.4l1.4 1.4 M1 12h2 M21 12h2 M4.2 19.8l1.4-1.4 M18.4 5.6l1.4-1.4" />}
            </svg>
            <span className="vn-rotulo">{claro ? 'Tema escuro' : 'Tema claro'}</span>
          </button>
          <time className="vn-relogio">{hora}</time>
          <span className="vn-legenda">SUAS LISTAS.<br />SUA TELA.</span>
          {radio.radio && radio.estado !== 'erro' && (
            <div className="vn-radio" title={radio.radio.nome}>
              <button type="button" className="nome" data-focusable="true" onClick={() => navigate('/radios')}>♪ {radio.radio.nome}</button>
              <button type="button" data-focusable="true" onClick={pararRadio} aria-label="Parar a rádio">■</button>
            </div>
          )}
        </div>
      </aside>

      {pedePin && (
        <div className="vn-pin-fundo" onClick={() => setPedePin(false)}>
          <div className="vn-pin" onClick={(e) => e.stopPropagation()}>
            <h2>Modo adulto (+18)</h2>
            <p>Digite o PIN para desbloquear</p>
            <input
              type="password" inputMode="numeric" pattern="[0-9]*" maxLength={4} placeholder="••••"
              value={pin} autoFocus
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              onKeyDown={(e) => { if (e.key === 'Enter' && pin.length === 4) enviarPin(); }}
            />
            <div className="vn-pin-botoes">
              <button type="button" onClick={() => { setPedePin(false); setPin(''); }}>Cancelar</button>
              <button type="button" className="primario" onClick={enviarPin} disabled={pin.length !== 4}>Desbloquear</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
