# fidalGO TV — Web Responsivo & Portal de Instalação (Vercel)

Interface web 100% responsiva (Celular, Tablet, Computador e Smart TV) do **fidalGO TV**, integrando:
- **Canais Ao Vivo** (catálogo fidalGO + listas `iptv-com/iptv` `brazil.m3u` e `world.m3u` deduplicadas via Serverless `/api/channels`).
- **Eventos Esportivos Ao Vivo** (`/api/events` + enriquecimento ESPN com play em 1 clique).
- **Filmes, Séries, Animes e Doramas** + camada completa com **11 Addons Stremio PT-BR**.
- **Página `/instalar` (`/app`)** com download direto, atalho curto `/tvbox` para o app **Downloader** e QR Code do aplicativo **fidalGO TV (Edição Leve & Acessível para Idosos)** para Android TV / TV Stick / Fire Stick, além do pacote para Smart TVs LG webOS.

---

## Como Hospedar na Vercel

1. Acesse [vercel.com/new](https://vercel.com/new) e importe o repositório **`edupandev/fidalgotv-web`** do GitHub.
2. Mantenha as configurações detectadas automaticamente (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. *(Opcional)* Em **Environment Variables**, configure:
   - `VITE_FIDALGO_API_URL` = `https://fidalgotv.ngrok.app` (usa o túnel residencial quando ligado e faz fallback automático para `/api/channels` e catálogo CDN da Vercel quando desligado).
4. Clique em **Deploy**.

---

## Desenvolvimento Local

```bash
npm install
npm run dev
```

Build de produção:

```bash
npm run build
```
