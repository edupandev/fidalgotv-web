import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MenuLateral } from '../visual/novo/MenuLateral';
import { visualNovoLigado } from '../visual/preferencia';
import { BarraTopo } from './BarraTopo';
import './AppDownload.css';

type AppId = 'tv_facil' | 'lg' | 'celular_web';

interface AppOption {
  id: AppId;
  aba: string;
  destaque?: string;
  titulo: string;
  subtitulo: string;
  urlDownload: string;
  atalhoCurto: string;
  rotuloBotao: string;
  tamanhoInfo: string;
  acessibilidade: string[];
  passos: { titulo: string; texto: string }[];
  extraUrlLabel?: string;
  extraUrl?: string;
}

const APK_RELEASE_URL = 'https://github.com/edupandev/fidalgotv-web/releases/latest/download/fidalGO-TV.apk';
const LG_IPK_URL = 'https://github.com/edupandev/fidalgotv/releases/latest/download/br.com.fidalgo.tv_1.0.0_all.ipk';
const LG_HOMEBREW_REPO = 'https://raw.githubusercontent.com/edupandev/fidalgotv/main/homebrew-repository.json';

const OPCOES: AppOption[] = [
  {
    id: 'tv_facil',
    aba: 'Android TV / TV Stick',
    destaque: 'Acessível p/ Idosos',
    titulo: 'fidalGO TV — Edição Leve & Acessível',
    subtitulo: 'Fire TV Stick, Mi TV Stick, Chromecast com Google TV, TV Box Android, Projetores e TVs TCL / Philips / Sony',
    urlDownload: APK_RELEASE_URL,
    atalhoCurto: '/tvbox',
    rotuloBotao: 'Baixar Aplicativo da TV (.apk)',
    tamanhoInfo: 'Versão 1.4.0 · Ultra-leve (ARM) · Android 7.1 ou superior',
    acessibilidade: [
      'Zero configuração: já abre com os canais prontos, sem digitar login, senha ou lista',
      'Letras grandes (XL), logos grandes e foco branco de alto contraste fácil de enxergar do sofá',
      '1 clique no botão OK já abre o canal em tela cheia imediatamente',
      'Funciona igual TV comum: números 0–9 trocam de canal e abre direto no último canal assistido',
      'Categorias sempre visíveis na lateral esquerda + proteção contra fechar sem querer',
      'SportsHub completo (Brasileirão, Copa do Brasil, Libertadores), Multi-Watch e Sleep Timer',
    ],
    passos: [
      {
        titulo: 'Abra o app "Downloader" na sua TV',
        texto: 'Na loja da TV (Play Store ou Amazon), abra o aplicativo gratuito Downloader.',
      },
      {
        titulo: 'Digite o endereço curto mostrado abaixo',
        texto: 'Digite apenas o endereço curto do site seguido de /tvbox e aperte Go. O download começa na hora.',
      },
      {
        titulo: 'Clique em Instalar e Abrir — pronto!',
        texto: 'Não precisa cadastrar nada: os canais ao vivo, esportes e filmes já abrem prontos para assistir.',
      },
    ],
  },
  {
    id: 'lg',
    aba: 'Smart TV LG',
    titulo: 'fidalGO TV para LG webOS',
    subtitulo: 'Smart TVs LG (webOS 4.0+) via Homebrew Channel ou instalador .ipk',
    urlDownload: LG_IPK_URL,
    atalhoCurto: '/lg',
    rotuloBotao: 'Baixar Pacote LG (.ipk)',
    tamanhoInfo: 'Versão 1.0.0 · br.com.fidalgo.tv · LG webOS',
    extraUrlLabel: 'Repositório para adicionar em Settings → Add Repository no LG Homebrew Channel:',
    extraUrl: LG_HOMEBREW_REPO,
    acessibilidade: [
      'Já pré-configurado com os canais brasileiros, eventos e catálogo fidalGO TV em Português',
      'Instalação direta em 1 clique pelo Homebrew Channel na TV LG',
      'Suporte completo ao controle Magic Remote e setas direcionais',
    ],
    passos: [
      {
        titulo: 'Abra o Homebrew Channel na TV LG',
        texto: 'Vá em Settings (engrenagem) → Add Repository.',
      },
      {
        titulo: 'Adicione o repositório do fidalGO TV',
        texto: 'Cole ou digite a URL do repositório Homebrew mostrada no quadro acima.',
      },
      {
        titulo: 'Instale o fidalGO TV',
        texto: 'Selecione o fidalGO TV na lista e clique em Install. Ele já abre configurado.',
      },
    ],
  },
  {
    id: 'celular_web',
    aba: 'Celular / iPhone / PC',
    titulo: 'Instalar Web App (PWA) ou APK no Celular',
    subtitulo: 'Funciona direto no navegador em Android, iPhone, iPad, Tablet e Computador (sem ocupar memória)',
    urlDownload: APK_RELEASE_URL,
    atalhoCurto: '/',
    rotuloBotao: 'Baixar APK Android (Opcional)',
    tamanhoInfo: 'Site 100% Responsivo · PWA instalável na Tela Inicial',
    acessibilidade: [
      'No iPhone / iPad (Safari): toque em Compartilhar → "Adicionar à Tela de Início"',
      'No Android (Chrome): toque nos 3 pontinhos → "Instalar aplicativo" (ou baixe o APK acima)',
      'No Computador (Chrome / Edge): clique no ícone de instalar na barra de endereço',
    ],
    passos: [
      {
        titulo: 'Abra este site no celular ou tablet',
        texto: 'Aponte a câmera do celular para o QR Code ao lado para abrir instantaneamente.',
      },
      {
        titulo: 'Adicione à Tela de Início',
        texto: 'Use a opção "Instalar aplicativo" ou "Adicionar à Tela de Início" do navegador.',
      },
      {
        titulo: 'Assista em qualquer lugar',
        texto: 'O ícone do fidalGO TV fica na sua tela inicial em tela cheia, leve e rápido.',
      },
    ],
  },
];

function detectarAbaPadrao(): AppId {
  if (typeof navigator === 'undefined') return 'tv_facil';
  const ua = navigator.userAgent;
  if (/Web0S|webOS|NetCast/i.test(ua)) return 'lg';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'celular_web';
  return 'tv_facil';
}

export function AppDownload() {
  const navigate = useNavigate();
  const vn = visualNovoLigado();
  const padrao = useMemo(() => detectarAbaPadrao(), []);
  const [aba, setAba] = useState<AppId>(padrao);
  const [copiado, setCopiado] = useState<string | null>(null);

  const opcao = OPCOES.find((o) => o.id === aba) ?? OPCOES[0];
  const host = typeof window !== 'undefined' ? window.location.host : 'fidalgotv-web.vercel.app';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://fidalgotv-web.vercel.app';
  const enderecoCurto = `${host}${opcao.atalhoCurto}`;
  const urlCompletaAtalho = `${origin}${opcao.atalhoCurto}`;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(
    opcao.id === 'celular_web' ? origin : opcao.urlDownload,
  )}`;

  const copiar = (texto: string, chave: string) => {
    try {
      void navigator.clipboard.writeText(texto);
      setCopiado(chave);
      window.setTimeout(() => setCopiado(null), 2200);
    } catch {
      // ignore
    }
  };

  return (
    <div className="app-download-page">
      {vn ? <MenuLateral /> : <BarraTopo />}
      <div className="download-bg" aria-hidden="true">
        <div className="gradient-orb orb-1" />
        <div className="gradient-orb orb-2" />
      </div>

      <header className="download-header">
        <button className="back-link" onClick={() => navigate('/')} data-focusable="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          <span>Voltar ao Início</span>
        </button>
      </header>

      <main className="download-main">
        <section className="download-hero">
          <span className="download-kicker">INSTALAÇÃO FÁCIL & ACESSÍVEL</span>
          <h1>Instale o fidal<span>GO</span> TV</h1>
          <p>Feito para ser simples de instalar e muito fácil de usar — inclusive por idosos, sem precisar configurar nada.</p>
        </section>

        <div className="download-tabs download-tabs-3" role="tablist" aria-label="Escolha o aparelho">
          {OPCOES.map((o) => (
            <button
              key={o.id}
              role="tab"
              type="button"
              aria-selected={aba === o.id}
              className={`download-tab ${aba === o.id ? 'active' : ''}`}
              onClick={() => setAba(o.id)}
              data-focusable="true"
            >
              <span className="download-tab-label">{o.aba}</span>
              {o.destaque && <span className="download-badge">{o.destaque}</span>}
            </button>
          ))}
        </div>

        <section className="download-card" role="tabpanel">
          <div className="download-top-grid">
            <div className="download-top-info">
              <h2>{opcao.titulo}</h2>
              <p className="download-sub">{opcao.subtitulo}</p>

              <a
                className="download-button download-button-ciano"
                href={opcao.urlDownload}
                rel="noopener"
                data-focusable="true"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>{opcao.rotuloBotao}</span>
              </a>
              <p className="download-meta">{opcao.tamanhoInfo}</p>

              <div className="download-short-box">
                <div>
                  <span className="download-short-label">
                    {opcao.id === 'tv_facil' ? 'No app Downloader da TV, digite este endereço curto:' : 'Atalho rápido:'}
                  </span>
                  <code>{enderecoCurto}</code>
                </div>
                <button
                  type="button"
                  className="download-copy-btn"
                  onClick={() => copiar(urlCompletaAtalho, 'curto')}
                  data-focusable="true"
                >
                  {copiado === 'curto' ? 'Copiado!' : 'Copiar link'}
                </button>
              </div>

              {opcao.extraUrl && (
                <div className="download-short-box">
                  <div>
                    <span className="download-short-label">{opcao.extraUrlLabel}</span>
                    <code className="code-small">{opcao.extraUrl}</code>
                  </div>
                  <button
                    type="button"
                    className="download-copy-btn"
                    onClick={() => copiar(opcao.extraUrl!, 'extra')}
                    data-focusable="true"
                  >
                    {copiado === 'extra' ? 'Copiado!' : 'Copiar'}
                  </button>
                </div>
              )}
            </div>

            <div className="download-qr-card">
              <img
                src={qrSrc}
                alt="QR Code para baixar o fidalGO TV pelo celular"
                width={184}
                height={184}
                loading="lazy"
              />
              <strong>Baixar pelo Celular</strong>
              <span>Aponte a câmera para baixar o APK ou enviar para a TV</span>
            </div>
          </div>

          <div className="download-columns">
            <div>
              <h3>Passo a passo simples (3 etapas)</h3>
              <ol className="install-steps">
                {opcao.passos.map((p, i) => (
                  <li key={p.titulo}>
                    <span className="step-number">{i + 1}</span>
                    <div>
                      <strong>{p.titulo}</strong>
                      <p>{p.texto}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <h3>Pensado para facilitar (Modo Acessível)</h3>
              <ul className="requirements">
                {opcao.acessibilidade.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
