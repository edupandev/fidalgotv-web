/**
 * Ajustes: o que abrir ao iniciar, importar/exportar canais,
 * atalhos, limpezas e links.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BarraTopo } from '../components/BarraTopo';
import { FormListas } from '../components/FormListas';
import { ContasXtream } from '../components/ContasXtream';
import { ContasStalker } from '../components/ContasStalker';
import { definirTemaClaro, definirVisualNovo, useTemaClaro, useVisualNovo } from '../visual/preferencia';
import { definirTrocaAutomatica, remover as removerLembrete, useLembretes, useTrocaAutomatica } from '../services/lembretes';
import '../components/Listas.css';
import { useListas } from '../services/listas';
import { useLocalStorage } from '../hooks/useLocalStorage';
import { useCanais } from '../hooks/useCanais';
import { audioInteligenteService, CHAVE_AUDIO_INTELIGENTE } from '../services/audioInteligente';
import { zeroDelayService, CHAVE_ZERO_DELAY, type ModoZeroDelay } from '../services/zeroDelay';
import {
  aoMudar as aoMudarPersonalizados,
  exportarM3U,
  importar,
  limpar as limparPersonalizados,
  locais as canaisLocais,
} from '../services/canaisPersonalizados';
import type { Channel } from '../types/channel';
import './Ajustes.css';

export type AoIniciar = 'inicio' | 'ultimo';
export const CHAVE_AO_INICIAR = 'saimo-ao-iniciar';

export type ModoUpscaling = 'off' | 'hd' | '4k';
export const CHAVE_UPSCALING = 'saimo-upscaling';


const LIMPAR: { rotulo: string; chaves: string[]; aviso: string }[] = [
  { rotulo: 'Limpar “Continue assistindo”', chaves: ['saimo-continuar'], aviso: 'Histórico limpo' },
  { rotulo: 'Limpar buscas recentes', chaves: ['saimo-buscas-recentes'], aviso: 'Buscas limpas' },
  { rotulo: 'Limpar rádios ouvidas', chaves: ['saimo-radios-recentes'], aviso: 'Rádios limpas' },
  { rotulo: 'Limpar favoritos', chaves: ['tv-favorites', 'saimo-vod-favoritos'], aviso: 'Favoritos limpos' },
];

export function Ajustes() {
  const navigate = useNavigate();
  const canais = useCanais();
  const listas = useListas();
  const [favoritosIds] = useLocalStorage<string[]>('tv-favorites', []);
  const [aoIniciar, setAoIniciar] = useLocalStorage<AoIniciar>(CHAVE_AO_INICIAR, 'inicio');
  const [upscaling, setUpscaling] = useLocalStorage<ModoUpscaling>(CHAVE_UPSCALING, 'off');
  const [audioInteligente, setAudioInteligente] = useLocalStorage<boolean>(CHAVE_AUDIO_INTELIGENTE, true);
  const [zeroDelay, setZeroDelay] = useLocalStorage<ModoZeroDelay>(CHAVE_ZERO_DELAY, 'off');
  const [aviso, setAviso] = useState('');
  const visualNovo = useVisualNovo();
  const temaClaro = useTemaClaro();
  const lembretes = useLembretes();
  const trocaAutomatica = useTrocaAutomatica();
  const [personalizados, setPersonalizados] = useState<Channel[]>(canaisLocais);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const alterarAudioInteligente = (ativo: boolean) => {
    setAudioInteligente(ativo);
    audioInteligenteService.setAtivo(ativo);
  };

  const alterarZeroDelay = (modo: ModoZeroDelay) => {
    setZeroDelay(modo);
    zeroDelayService.setModo(modo);
  };

  const alterarUpscaling = (modo: ModoUpscaling) => {
    setUpscaling(modo);
    document.documentElement.dataset.upscaling = modo;
    window.dispatchEvent(new Event('saimo-upscaling-mudou'));
  };

  useEffect(() => aoMudarPersonalizados(() => setPersonalizados(canaisLocais())), []);

  const notificar = (msg: string) => {
    setAviso(msg);
    window.setTimeout(() => setAviso(''), 3000);
  };

  const limparDados = (chaves: string[], texto: string) => {
    chaves.forEach((c) => localStorage.removeItem(c));
    window.dispatchEvent(new Event('saimo-vod-favoritos-mudou'));
    notificar(texto);
  };

  const handleExportarTodos = () => {
    exportarM3U(canais, 'saimo-tv-todos-canais.m3u');
    notificar('Lista de canais exportada!');
  };

  const handleExportarFavoritos = () => {
    const favs = canais.filter((c) => favoritosIds.includes(c.id));
    if (!favs.length) {
      notificar('Você não tem canais favoritos para exportar');
      return;
    }
    exportarM3U(favs, 'saimo-tv-favoritos.m3u');
    notificar('Canais favoritos exportados!');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result;
      if (typeof text === 'string') {
        const qtd = importar(text);
        if (qtd > 0) {
          notificar(`${qtd} canal(is) importado(s) com sucesso!`);
        } else {
          notificar('Nenhum canal válido encontrado no arquivo.');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="tela tela-com-barra">
      <BarraTopo />
      <div className="tela-miolo ajustes">
        <h1 className="tela-titulo">Ajustes</h1>
        {aviso && <div className="ajustes-aviso">{aviso}</div>}

        <section className="ajustes-bloco" id="visual">
          <h2>Visual</h2>
          <p>O visual novo (menu lateral, destaque com imagem e fileiras de pôsteres) é o padrão. Dá para voltar ao anterior a qualquer momento.</p>
          <div className="pilulas">
            <button className={visualNovo ? 'on' : ''} onClick={() => { definirVisualNovo(true); notificar('Visual novo'); }}>Novo</button>
            <button className={!visualNovo ? 'on' : ''} onClick={() => { definirVisualNovo(false); notificar('Visual anterior'); }}>Anterior</button>
          </div>
          {visualNovo && (
            <>
              <h3 className="ajustes-subtitulo">Tema</h3>
              <div className="pilulas">
                <button className={!temaClaro ? 'on' : ''} onClick={() => { definirTemaClaro(false); notificar('Tema escuro'); }}>Escuro</button>
                <button className={temaClaro ? 'on' : ''} onClick={() => { definirTemaClaro(true); notificar('Tema claro'); }}>Claro</button>
              </div>
            </>
          )}
        </section>

        <section className="ajustes-bloco" id="listas">
          <h2>Listas</h2>
          <p>Os endereços de onde o site lê os canais e os filmes e séries. Já vêm preenchidos; troque por outros, ou deixe em branco e salve para desligar uma lista (o site fica vazio naquela parte).</p>
          <FormListas
            key={`${listas.canais}|${listas.filmes}`}
            permitirApagar
            aoSalvar={() => notificar('Listas salvas')}
            aoApagar={() => notificar('Lista desligada')}
            aoRestaurar={() => notificar('Endereço padrão restaurado')}
          />
        </section>

        <section className="ajustes-bloco" id="xtream">
          <h2>Contas Xtream Codes</h2>
          <p>Entre no painel IPTV com servidor, usuário e senha. Os canais ao vivo da conta aparecem junto com os da lista acima e são atualizados sozinhos a cada 12 horas. Filmes e séries continuam vindo dos addons.</p>
          <ContasXtream notificar={notificar} />
        </section>

        <section className="ajustes-bloco" id="lembretes">
          <h2>Lembretes</h2>
          <p>Marque um programa que ainda vai começar no Guia (botão "Lembrar"). Um minuto antes aparece um aviso; na hora, o app pode mudar para o canal sozinho.</p>
          <div className="pilulas">
            <button className={trocaAutomatica ? 'on' : ''} onClick={() => { definirTrocaAutomatica(true); notificar('Troca automática ligada'); }}>Mudar de canal sozinho</button>
            <button className={!trocaAutomatica ? 'on' : ''} onClick={() => { definirTrocaAutomatica(false); notificar('Só avisar'); }}>Só avisar</button>
          </div>
          {lembretes.length === 0 ? (
            <p className="ajustes-vazio">Nenhum lembrete marcado.</p>
          ) : (
            <div className="listas-form">
              {lembretes.map((l) => (
                <div className="listas-campo listas-conta" key={l.id}>
                  <div className="listas-rotulo">
                    <label>{l.titulo}</label>
                    <span className="listas-acoes">
                      <button type="button" className="listas-apagar" onClick={() => { removerLembrete(l.id); notificar('Lembrete removido'); }}>Remover</button>
                    </span>
                  </div>
                  <small>
                    {l.canalNome} · {new Date(l.inicio).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })} às {new Date(l.inicio).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </small>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="ajustes-bloco" id="stalker">
          <h2>Portais Stalker / MAG</h2>
          <p>Para listas que o fornecedor entrega como portal de aparelho MAG: endereço do portal e o MAC cadastrado nele. Os canais aparecem junto com os demais e são atualizados a cada 12 horas.</p>
          <ContasStalker notificar={notificar} />
        </section>

        <section className="ajustes-bloco">
          <h2>Addons e Plugins do Nuvio</h2>
          <p>Gerencie provedores de filmes, séries e animes, ative ou desative extensões e adicione novos links de manifesto do Nuvio (PleiadesStream, FenixFlix, Cinebra e catálogos).</p>
          <div className="ajustes-botoes">
            <button className="ajustes-botao destaque" onClick={() => navigate('/addons')}>
              Gerenciar Addons do Nuvio
            </button>
          </div>
        </section>

        <section className="ajustes-bloco">
          <h2>Ao iniciar</h2>
          <p>O que o site abre quando você entra.</p>
          <div className="pilulas">
            <button className={aoIniciar === 'inicio' ? 'on' : ''} onClick={() => setAoIniciar('inicio')}>Início</button>
            <button className={aoIniciar === 'ultimo' ? 'on' : ''} onClick={() => setAoIniciar('ultimo')}>Último canal assistido</button>
          </div>
        </section>

        <section className="ajustes-bloco">
          <h2>Super Resolução (Upscaling)</h2>
          <p>Reconstrói bordas e realça a nitidez do vídeo em tempo real (HD → Full HD e Full HD → 4K).</p>
          <div className="pilulas">
            <button className={upscaling === 'off' ? 'on' : ''} onClick={() => alterarUpscaling('off')}>Desligado</button>
            <button className={upscaling === 'hd' ? 'on' : ''} onClick={() => alterarUpscaling('hd')}>Nitidez HD (720p → Full HD)</button>
            <button className={upscaling === '4k' ? 'on' : ''} onClick={() => alterarUpscaling('4k')}>Super Resolução Ultra (Full HD → 4K)</button>
          </div>
        </section>

        <section className="ajustes-bloco">
          <h2>Áudio Inteligente (Nivelar Volume)</h2>
          <p>Nivela dinamicamente o volume entre diferentes canais e fontes, eliminando discrepâncias sonoras.</p>
          <div className="pilulas">
            <button className={audioInteligente ? 'on' : ''} onClick={() => alterarAudioInteligente(true)}>Ligado</button>
            <button className={!audioInteligente ? 'on' : ''} onClick={() => alterarAudioInteligente(false)}>Desligado</button>
          </div>
        </section>

        <section className="ajustes-bloco">
          <h2>Zero Delay (Menor Atraso ao Vivo)</h2>
          <p>Reduz o atraso da transmissão para acompanhar eventos esportivos e notícias no tempo real mais próximo do estádio/emissora.</p>
          <div className="pilulas">
            <button className={zeroDelay === 'off' ? 'on' : ''} onClick={() => alterarZeroDelay('off')}>
              Desligado
            </button>
            <button className={zeroDelay === 'equilibrado' ? 'on' : ''} onClick={() => alterarZeroDelay('equilibrado')}>
              Equilibrado
            </button>
            <button className={zeroDelay === 'agressivo' ? 'on' : ''} onClick={() => alterarZeroDelay('agressivo')}>
              Agressivo (Ultra)
            </button>
          </div>
          {zeroDelay === 'agressivo' && (
            <p className="ajustes-dica" style={{ fontSize: '0.85rem', color: '#ffaa00', marginTop: '8px' }}>
              ⚡ <strong>Modo Agressivo:</strong> Cola na ponta máxima da transmissão ignorando margens de segurança. Busca estar o mais ao vivo possível sem recuo automático.
            </p>
          )}
          {zeroDelay === 'equilibrado' && (
            <p className="ajustes-dica" style={{ fontSize: '0.85rem', color: '#4ade80', marginTop: '8px' }}>
              ✓ <strong>Modo Equilibrado:</strong> Reduz o atraso consideravelmente com perseguição suave e proteção inteligente contra travamentos.
            </p>
          )}
        </section>

        <section className="ajustes-bloco">
          <h2>Canais e listas (M3U / TXT)</h2>
          <p>Exporte seus canais favoritos ou importe uma lista própria de IPTV.</p>
          <div className="ajustes-botoes">
            <button className="ajustes-botao" onClick={handleExportarTodos}>Exportar todos os canais (M3U)</button>
            <button className="ajustes-botao" onClick={handleExportarFavoritos}>Exportar favoritos (M3U)</button>
            <button className="ajustes-botao destaque" onClick={() => fileInputRef.current?.click()}>
              Importar lista (.m3u / .txt)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".m3u,.m3u8,.txt"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            {personalizados.length > 0 && (
              <button
                className="ajustes-botao perigo"
                onClick={() => {
                  limparPersonalizados();
                  notificar('Canais importados removidos.');
                }}
              >
                Limpar {personalizados.length} canais importados
              </button>
            )}
          </div>
        </section>

        <section className="ajustes-bloco">
          <h2>Dados deste navegador</h2>
          <div className="ajustes-botoes">
            {LIMPAR.map((l) => (
              <button key={l.rotulo} className="ajustes-botao" onClick={() => limparDados(l.chaves, l.aviso)}>{l.rotulo}</button>
            ))}
          </div>
        </section>

        <section className="ajustes-bloco">
          <h2>Mais</h2>
          <div className="ajustes-botoes">
            <button className="ajustes-botao" onClick={() => navigate('/app')}>Baixar o app (TV Box, celular, Mac, Windows)</button>
            <button className="ajustes-botao" onClick={() => navigate('/novidades')}>Novidades</button>
            <a className="ajustes-botao" href="https://discord.gg/8DKqT3xJvD" target="_blank" rel="noreferrer noopener">Comunidade no Discord</a>
            {listas.canais && (
              <a className="ajustes-botao" href={`${listas.canais}catalogo.txt`} target="_blank" rel="noreferrer noopener">Lista de canais (texto)</a>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
