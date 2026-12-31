import { useState, useEffect } from 'react';
import { BarraTopo } from '../components/BarraTopo';
import {
  getInstalledAddons,
  toggleAddon,
  removeAddon,
  addCustomAddon,
  isBestCineAuthenticated,
  setBestCineToken,
  isPenguPlayAuthenticated,
  setPenguPlayToken,
  updateAddonUrl,
  fetchJsonAddon,
  COMMUNITY_ADDONS_PRESETS,
  type StremioAddon,
} from '../services/stremioAddonsService';
import './Addons.css';

export function Addons() {
  const [addons, setAddons] = useState<StremioAddon[]>([]);
  const [novaUrl, setNovaUrl] = useState('');
  const [bestCineToken, setBestCineTokenInput] = useState('');
  const [penguToken, setPenguTokenInput] = useState('');
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [editandoUrl, setEditandoUrl] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [aviso, setAviso] = useState('');
  const [bestCineAutenticado, setBestCineAutenticado] = useState(false);
  const [penguAutenticado, setPenguAutenticado] = useState(false);

  const recarregar = () => {
    setAddons(getInstalledAddons());
    setBestCineAutenticado(isBestCineAuthenticated());
    setPenguAutenticado(isPenguPlayAuthenticated());
  };

  useEffect(() => {
    recarregar();
    const escutar = () => recarregar();
    window.addEventListener('saimo-addons-mudou', escutar);
    return () => window.removeEventListener('saimo-addons-mudou', escutar);
  }, []);

  const notificar = (msg: string) => {
    setAviso(msg);
    setTimeout(() => setAviso(''), 4000);
  };

  const handleAdicionar = async (urlParaAdicionar?: string) => {
    const url = (urlParaAdicionar || novaUrl).trim();
    if (!url) {
      notificar('Digite ou cole a URL do manifesto do addon');
      return;
    }

    setCarregando(true);
    try {
      const instalado = await addCustomAddon(url);
      notificar(`Add-on "${instalado.name}" instalado com sucesso!`);
      if (!urlParaAdicionar) setNovaUrl('');
      recarregar();
    } catch (err: any) {
      notificar(`Erro ao instalar add-on: ${err.message || 'URL inválida'}`);
    } finally {
      setCarregando(false);
    }
  };

  const handleToggle = (id: string, atual: boolean) => {
    toggleAddon(id, !atual);
    notificar(!atual ? 'Add-on ativado' : 'Add-on desativado');
    recarregar();
  };

  const handleRemover = (id: string, nome: string) => {
    removeAddon(id);
    notificar(`Add-on "${nome}" removido`);
    recarregar();
  };

  const handleSalvarBestCine = () => {
    const val = bestCineToken.trim();
    if (!val) {
      notificar('Cole o link do seu manifesto ou token do BestCine');
      return;
    }
    try {
      setBestCineToken(val);
      notificar('✓ BestCine configurado com sucesso!');
      setBestCineTokenInput('');
      recarregar();
    } catch (err: any) {
      notificar(`Erro ao configurar BestCine: ${err.message || 'Token inválido'}`);
    }
  };

  const handleSalvarPenguPlay = () => {
    const val = penguToken.trim();
    if (!val) {
      notificar('Cole o auth_token ou link do manifesto do PenguPlay');
      return;
    }
    try {
      setPenguPlayToken(val);
      notificar('✓ PenguPlay configurado com sucesso!');
      setPenguTokenInput('');
      recarregar();
    } catch (err: any) {
      notificar(`Erro ao configurar PenguPlay: ${err.message || 'Token inválido'}`);
    }
  };

  const handleSalvarUrlEditada = (addon: StremioAddon) => {
    const val = editandoUrl.trim();
    if (!val) {
      notificar('Informe a URL do manifest.json');
      return;
    }
    try {
      updateAddonUrl(addon.id, val);
      setEditandoId(null);
      setEditandoUrl('');
      notificar(`✓ URL de "${addon.name}" atualizada!`);
      recarregar();
    } catch (err: any) {
      notificar(`Erro ao atualizar URL: ${err.message || 'URL inválida'}`);
    }
  };

  const handleTestar = async (addon: StremioAddon) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 7000);
    try {
      const data = await fetchJsonAddon(addon.manifestUrl, ctl.signal);
      if (data && data.id) {
        notificar(`✓ Add-on "${addon.name}" está respondendo online (${data.version || 'OK'})!`);
      } else {
        notificar(`⚠ Add-on "${addon.name}" não respondeu ou está offline no momento`);
      }
    } catch {
      notificar(`❌ Não foi possível conectar ao add-on "${addon.name}"`);
    } finally {
      clearTimeout(timer);
    }
  };

  const addonBestCine = addons.find((a) => a.id === 'bestcine');
  const addonPenguPlay = addons.find((a) => a.id === 'penguplay');

  return (
    <div className="tela tela-com-barra">
      <BarraTopo />
      <div className="tela-miolo addons-tela">
        <h1 className="tela-titulo">Addons e Plugins do Nuvio</h1>
        <p className="addons-header-desc">
          O fidalGO consulta plugins e addons compatíveis com o ecossistema Nuvio em tempo real ao abrir qualquer filme, série ou anime.
          As fontes encontradas nos addons ativos são priorizadas na reprodução automática.
        </p>

        {aviso && <div className="addons-aviso">{aviso}</div>}

        {/* Contas com Token (BestCine e PenguPlay) */}
        <section className={`addons-bloco addons-bestcine-bloco ${bestCineAutenticado ? 'autenticado' : 'requer-auth'}`}>
          <div className="addons-bestcine-cabecalho">
            <div>
              <span className="addons-bestcine-tag">🔑 Token Pessoal</span>
              <h2>BestCine (Login com Google)</h2>
            </div>
            <div className={`addons-status-pill ${bestCineAutenticado ? 'ativo' : 'alerta'}`}>
              {bestCineAutenticado ? '✓ Conectado' : '⚠️ Requer Token'}
            </div>
          </div>
          <p className="addons-bestcine-desc">
            Conecte sua conta Google gratuita em <strong>bestcine.dpdns.org</strong>, gere seu link pessoal ou token e cole abaixo:
          </p>
          <div className="addons-form-adicionar" style={{ marginTop: '10px', marginBottom: '10px' }}>
            <a href="https://bestcine.dpdns.org" target="_blank" rel="noreferrer" className="addons-btn-link">
              Abrir BestCine ↗
            </a>
            <input
              type="text"
              className="addons-input"
              placeholder={bestCineAutenticado ? addonBestCine?.manifestUrl || 'Link pessoal ativo' : 'Cole: https://bestcine.dpdns.org/.../manifest.json ou seu token'}
              value={bestCineToken}
              onChange={(e) => setBestCineTokenInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSalvarBestCine()}
            />
            <button className="addons-btn-adicionar" onClick={handleSalvarBestCine}>
              {bestCineAutenticado ? 'Atualizar Token' : 'Salvar Token'}
            </button>
          </div>
        </section>

        <section className={`addons-bloco addons-bestcine-bloco ${penguAutenticado ? 'autenticado' : 'requer-auth'}`}>
          <div className="addons-bestcine-cabecalho">
            <div>
              <span className="addons-bestcine-tag">🔑 Token Pessoal</span>
              <h2>PenguPlay (auth_token)</h2>
            </div>
            <div className={`addons-status-pill ${penguAutenticado ? 'ativo' : 'alerta'}`}>
              {penguAutenticado ? '✓ Conectado' : '⚠️ Requer Token'}
            </div>
          </div>
          <p className="addons-bestcine-desc">
            Gere seu token ou link de instalação em <strong>pengu.uk</strong> e cole abaixo para liberar os streams do PenguPlay:
          </p>
          <div className="addons-form-adicionar" style={{ marginTop: '10px', marginBottom: '10px' }}>
            <a href="https://pengu.uk" target="_blank" rel="noreferrer" className="addons-btn-link">
              Abrir PenguPlay ↗
            </a>
            <input
              type="text"
              className="addons-input"
              placeholder={penguAutenticado ? addonPenguPlay?.manifestUrl || 'Link pessoal ativo' : 'Cole seu auth_token ou https://pengu.uk/.../manifest.json'}
              value={penguToken}
              onChange={(e) => setPenguTokenInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSalvarPenguPlay()}
            />
            <button className="addons-btn-adicionar" onClick={handleSalvarPenguPlay}>
              {penguAutenticado ? 'Atualizar Token' : 'Salvar Token'}
            </button>
          </div>
        </section>

        {/* Adicionar Add-on por URL */}
        <section className="addons-bloco">
          <h2>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Adicionar Novo Addon ou Plugin do Nuvio
          </h2>
          <p>
            Cole o link do manifesto (ex: <code>https://addon.exemplo.com/manifest.json</code> ou repositório de plugin Nuvio).
          </p>
          <div className="addons-form-adicionar">
            <input
              type="text"
              className="addons-input"
              placeholder="https://.../manifest.json"
              value={novaUrl}
              onChange={(e) => setNovaUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdicionar()}
              disabled={carregando}
            />
            <button
              className="addons-btn-adicionar"
              onClick={() => handleAdicionar()}
              disabled={carregando}
            >
              {carregando ? 'Instalando...' : 'Instalar Add-on'}
            </button>
          </div>
        </section>

        {/* Lista de Add-ons Instalados */}
        <section className="addons-bloco">
          <h2>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <path d="M8 21h8M12 17v4" />
            </svg>
            Add-ons Instalados ({addons.length})
          </h2>
          <p>
            Ative ou desative provedores de stream conforme sua preferência.
          </p>

          <div className="addons-lista">
            {addons.map((addon) => (
              <div
                key={addon.id}
                className={`addon-card ${!addon.enabled ? 'desativado' : ''}`}
              >
                <div className="addon-info">
                  <div className="addon-titulo-linha">
                    <span className="addon-nome">{addon.name}</span>
                    <span className={`addon-badge ${addon.builtIn ? 'padrao' : 'custom'}`}>
                      {addon.builtIn ? 'Padrão' : 'Personalizado'}
                    </span>
                    <span className={`addon-badge ${addon.enabled ? 'ativo' : 'inativo'}`}>
                      {addon.enabled ? 'Ativo' : 'Desativado'}
                    </span>
                  </div>
                  {addon.description && (
                    <div className="addon-desc">{addon.description}</div>
                  )}
                  <div className="addon-url" title={addon.manifestUrl}>
                    {addon.manifestUrl}
                  </div>
                  {editandoId === addon.id && (
                    <div className="addons-form-adicionar" style={{ marginTop: '10px' }}>
                      <input
                        type="text"
                        className="addons-input"
                        value={editandoUrl}
                        onChange={(e) => setEditandoUrl(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSalvarUrlEditada(addon)}
                      />
                      <button className="addon-btn toggle-on" onClick={() => handleSalvarUrlEditada(addon)}>
                        Salvar
                      </button>
                      <button className="addon-btn" onClick={() => setEditandoId(null)}>
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>

                <div className="addon-acoes">
                  <button
                    className={`addon-btn ${addon.enabled ? 'toggle-on' : 'toggle-off'}`}
                    onClick={() => handleToggle(addon.id, addon.enabled)}
                    title={addon.enabled ? 'Desativar addon' : 'Ativar addon'}
                  >
                    {addon.enabled ? 'Ativado' : 'Desativado'}
                  </button>
                  <button
                    className="addon-btn"
                    onClick={() => handleTestar(addon)}
                    title="Testar conexão"
                  >
                    Testar
                  </button>
                  <button
                    className="addon-btn"
                    onClick={() => {
                      setEditandoId(editandoId === addon.id ? null : addon.id);
                      setEditandoUrl(addon.manifestUrl);
                    }}
                    title="Alterar URL do manifest.json"
                  >
                    Editar URL
                  </button>
                  {!addon.builtIn && (
                    <button
                      className="addon-btn perigo"
                      onClick={() => handleRemover(addon.id, addon.name)}
                      title="Remover addon"
                    >
                      Remover
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Sugestões Populares */}
        <section className="addons-bloco">
          <h2>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
            Sugestões da Comunidade
          </h2>
          <p>
            Add-ons e Plugins populares do Nuvio para instalar com apenas 1 clique:
          </p>

          <div className="addon-sugestoes-grid">
            {COMMUNITY_ADDONS_PRESETS.map((preset) => {
              const jaInstalado = addons.some((a) => a.id === preset.id);
              return (
                <div key={preset.id} className="addon-sugestao-card">
                  <div>
                    <div className="addon-sugestao-titulo">{preset.name}</div>
                    <div className="addon-sugestao-desc">{preset.description}</div>
                  </div>
                  <button
                    className={`addon-btn ${jaInstalado ? '' : 'toggle-on'}`}
                    onClick={() => {
                      if (!jaInstalado) {
                        handleAdicionar(preset.manifestUrl);
                      } else {
                        notificar(`O add-on "${preset.name}" já está instalado.`);
                      }
                    }}
                    disabled={jaInstalado || carregando}
                  >
                    {jaInstalado ? '✓ Já Instalado' : '+ Adicionar'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
