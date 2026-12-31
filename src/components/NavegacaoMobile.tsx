import { useLocation, useNavigate } from 'react-router-dom';
import './NavegacaoMobile.css';

interface Item {
  caminho: string;
  rotulo: string;
  prefixos?: string[];
  icone: React.ReactNode;
}

const ICONE = {
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.9,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

const ITENS: Item[] = [
  {
    caminho: '/',
    rotulo: 'Início',
    icone: <svg {...ICONE}><path d="M3 10.5 12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1z" /></svg>,
  },
  {
    caminho: '/tv',
    rotulo: 'Ao Vivo',
    prefixos: ['/tv/'],
    icone: <svg {...ICONE}><rect x="2" y="7" width="20" height="14" rx="2" /><path d="m17 2-5 5-5-5" /></svg>,
  },
  {
    caminho: '/eventos',
    rotulo: 'Esportes',
    icone: <svg {...ICONE}><circle cx="12" cy="12" r="9" /><path d="M12 7l4 3-1.5 5h-5L8 10z" /></svg>,
  },
  {
    caminho: '/filmes',
    rotulo: 'Catálogo',
    prefixos: ['/movies', '/series', '/animes', '/doramas', '/animacoes'],
    icone: <svg {...ICONE}><rect x="2" y="3" width="20" height="18" rx="2" /><path d="M7 3v18M17 3v18M2 9h20M2 15h20" /></svg>,
  },
  {
    caminho: '/instalar',
    rotulo: 'Na TV',
    prefixos: ['/app'],
    icone: <svg {...ICONE}><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>,
  },
];

export function NavegacaoMobile() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  return (
    <nav className="navegacao-mobile" aria-label="Navegação principal">
      {ITENS.map((item) => {
        const ativa =
          item.caminho === '/'
            ? pathname === '/'
            : pathname === item.caminho ||
              pathname.startsWith(`${item.caminho}/`) ||
              (item.prefixos?.some((p) => pathname.startsWith(p)) ?? false);
        return (
          <button
            key={item.caminho}
            type="button"
            className={`navegacao-mobile-item${ativa ? ' ativa' : ''}`}
            aria-current={ativa ? 'page' : undefined}
            onClick={() => {
              if (ativa) {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
              }
              navigate(item.caminho);
            }}
          >
            {item.icone}
            <span>{item.rotulo}</span>
          </button>
        );
      })}
    </nav>
  );
}
