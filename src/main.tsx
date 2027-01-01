import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/dpad-navigation.css'
import App from './App.tsx'
// Chave do visual novo (Ajustes > Visual): põe a classe `vn` no <html> antes da primeira pintura.
import './visual/preferencia'
// Tema visual fidalGO (Apple tvOS / Liquid Glass): carregado por último para sobrepor o visual.
import './styles/fidalgo-theme.css'
import './styles/fidalgo-responsive.css'
import './styles/yumeiro-tsuki.css'

// Android TV / TV Box (APK fidalGO, Fire TV, Mi Box): modo otimizado sem blur pesado na GPU.
if (/Android TV|SmartTV|BRAVIA|MiBox|MiStick|FireTV|AFT|CrKey|FidalGoTV|FIDALGO/i.test(navigator.userAgent)) {
  document.documentElement.classList.add('fidalgo-tv')
}
import { iniciar as iniciarTelemetria } from './services/telemetria'
import { migrarUmaVez } from './services/listas'
import { iniciarTv } from './plataforma/tv'
import { sondarProxy } from './utils/streamUrl'

// Antes de qualquer tela: esquece o que as versões anteriores guardaram de listas.
migrarUmaVez()
iniciarTv()
// O proxy do site pode estar cortado pela cota do dia: confere ao abrir e a cada 10 minutos.
window.setInterval(() => { void sondarProxy() }, 10 * 60 * 1000)
iniciarTelemetria()

// A tela só abre depois da sondagem do proxy (no máximo 1,5 s): o player monta as tentativas de cada
// canal ao abrir, e precisa saber se o proxy do site está de pé ou cortado pela cota do dia.
const montarApp = () => {
  const el = document.getElementById('root');
  if (el) {
    createRoot(el).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  }
};

const sondagem = Promise.race([sondarProxy(), new Promise<void>((ok) => window.setTimeout(ok, 1500))]);
sondagem.then(montarApp, montarApp);

// Casca do app em cache e o site instalável como app (só no site publicado:
// no app de desktop e em desenvolvimento, nada de service worker).
if ('serviceWorker' in navigator && import.meta.env.PROD && !import.meta.env.VITE_TV && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
