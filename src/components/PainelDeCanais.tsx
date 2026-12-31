import { useState, useMemo, useRef, useEffect, useCallback, memo } from 'react';
import type { Channel } from '../types/channel';
import type { Program } from '../types/epg';
import { categoryOrder } from '../data/categorias';
import { getCurrentProgram, onEPGUpdate } from '../services/epgService';
import './PainelDeCanais.css';

interface PainelDeCanaisProps {
  channels: Channel[];
  activeChannelId: string | null;
  favorites: string[];
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  hasActivePlayer?: boolean;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: string) => void;
  onSelectVariant?: (channel: Channel, variantIndex: number) => void;
  onOpenOtherScreen?: (channel: Channel) => void;
  isMultiScreen?: boolean;
  isMobileInline?: boolean;
  activeSide?: 'primary' | 'secondary';
  onSelectSide?: (side: 'primary' | 'secondary') => void;
  hasSecondChannel?: boolean;
}

const VIRTUAL_THRESHOLD = 300;
const VISIBLE_WINDOW_RADIUS = 16; // janela visível + ±10 cards de margem

function calcProgressPct(prog: Program | null | undefined, nowMs: number): number {
  if (!prog?.startTime || !prog?.endTime) return 0;
  const start = prog.startTime instanceof Date ? prog.startTime.getTime() : new Date(prog.startTime).getTime();
  const end = prog.endTime instanceof Date ? prog.endTime.getTime() : new Date(prog.endTime).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const pct = ((nowMs - start) / (end - start)) * 100;
  return Math.min(100, Math.max(0, pct));
}

interface ChannelCardItemProps {
  channel: Channel;
  isFocused: boolean;
  isPlaying: boolean;
  programTitle: string;
  onFocusCard: (channel: Channel, repeat: boolean) => void;
  onHoverCard: (channel: Channel) => void;
  onSelect: (channel: Channel) => void;
  onContextMenu: (e: React.MouseEvent, channel: Channel) => void;
}

const ChannelCardItem = memo(function ChannelCardItem({
  channel,
  isFocused,
  isPlaying,
  programTitle,
  onFocusCard,
  onHoverCard,
  onSelect,
  onContextMenu,
}: ChannelCardItemProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={channel.name}
      data-focusable="true"
      data-channel-id={channel.id}
      className={`focusable channel-card ${isFocused ? 'is-focused' : ''} ${isPlaying ? 'is-playing' : ''}`}
      onFocus={() => onFocusCard(channel, false)}
      onMouseEnter={() => onHoverCard(channel)}
      onClick={() => onSelect(channel)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13) {
          e.preventDefault();
          e.stopPropagation();
          onSelect(channel);
        }
      }}
      onContextMenu={(e) => onContextMenu(e, channel)}
    >
      {channel.logo && !logoFailed ? (
        <img
          src={channel.logo}
          alt={channel.name}
          className="channel-card-logo"
          loading="lazy"
          decoding="async"
          width={120}
          height={60}
          onError={() => setLogoFailed(true)}
        />
      ) : (
        <span className="channel-card-fallback-name">{channel.name}</span>
      )}

      <div className="channel-card-now-playing" aria-hidden={!isFocused}>
        Passando agora: {programTitle}
      </div>
    </div>
  );
});

export const PainelDeCanais = memo(function PainelDeCanais({
  channels,
  activeChannelId,
  favorites,
  isOpen,
  onClose,
  onBack,
  hasActivePlayer = false,
  onSelectChannel,
  onToggleFavorite,
  onSelectVariant,
  onOpenOtherScreen,
  isMultiScreen = false,
  isMobileInline = false,
  activeSide = 'primary',
  onSelectSide,
  hasSecondChannel = true,
}: PainelDeCanaisProps) {
  const [categoriaAtiva, setCategoriaAtiva] = useState<string>('Todos');
  const [epgTick, setEpgTick] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [menuContexto, setMenuContexto] = useState<{ x: number; y: number; channel: Channel } | null>(null);

  // Separação estrita: foco (atualiza só o Hero com debounce) vs reprodução (só no Enter/clique)
  const [focusedChannelId, setFocusedChannelId] = useState<string | null>(() => activeChannelId ?? channels[0]?.id ?? null);
  const [heroChannelId, setHeroChannelId] = useState<string | null>(() => activeChannelId ?? channels[0]?.id ?? null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [heroLogoFailed, setHeroLogoFailed] = useState(false);
  const [scrollCenterIndex, setScrollCenterIndex] = useState(0);
  const [isMobileViewport, setIsMobileViewport] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768);

  const railRef = useRef<HTMLDivElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const backBtnRef = useRef<HTMLButtonElement>(null);
  const heroDebounceRef = useRef<number | null>(null);
  const lastKeyRepeatRef = useRef(false);
  const shouldCenterOnFocusRef = useRef(false);
  const holdScrollIntervalRef = useRef<number | null>(null);

  // Atualiza dimensão de viewport para cálculo de placeholder quando > 300 canais
  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Assina atualizações do EPG em memória
  useEffect(() => {
    const unsub = onEPGUpdate(() => setEpgTick((t) => t + 1));
    return () => unsub();
  }, []);

  // Atualiza barra de progresso no máx. 1x a cada 30s e apenas com a aba visível
  useEffect(() => {
    const updateClock = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    const intervalId = window.setInterval(updateClock, 30_000);
    document.addEventListener('visibilitychange', updateClock);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', updateClock);
    };
  }, []);

  // Categorias dinâmicas (incluindo Favoritos)
  const categorias = useMemo(() => {
    const set = new Set<string>();
    channels.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    const ordenadas = categoryOrder.filter((cat) => set.has(cat));
    const extras = [...set].filter((cat) => !categoryOrder.includes(cat)).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return ['Todos', 'Favoritos', ...ordenadas, ...extras];
  }, [channels]);

  // Filtra canais em memória sem recarregar nem chamar rede
  const canaisFiltrados = useMemo(() => {
    if (categoriaAtiva === 'Favoritos') {
      return channels.filter((ch) => favorites.includes(ch.id));
    }
    if (categoriaAtiva !== 'Todos') {
      return channels.filter((ch) => ch.category === categoriaAtiva);
    }
    return channels;
  }, [channels, categoriaAtiva, favorites]);

  // Debounce de 160ms (entre 150-200ms) para atualizar o HERO durante navegação rápida
  const scheduleHeroUpdate = useCallback((channelId: string, immediate = false) => {
    if (heroDebounceRef.current !== null) {
      window.clearTimeout(heroDebounceRef.current);
      heroDebounceRef.current = null;
    }
    if (immediate) {
      setHeroChannelId(channelId);
      return;
    }
    heroDebounceRef.current = window.setTimeout(() => {
      setHeroChannelId(channelId);
      heroDebounceRef.current = null;
    }, 160);
  }, []);

  useEffect(() => {
    return () => {
      if (heroDebounceRef.current !== null) {
        window.clearTimeout(heroDebounceRef.current);
      }
    };
  }, []);

  // Garante sempre um card focado ao abrir a aba, ao voltar do player ou ao atualizar a lista/filtro
  useEffect(() => {
    if (!isOpen && !isMobileInline) return;
    if (canaisFiltrados.length === 0) return;

    setFocusedChannelId((prevId) => {
      if (prevId && canaisFiltrados.some((c) => c.id === prevId)) {
        return prevId;
      }
      if (activeChannelId && canaisFiltrados.some((c) => c.id === activeChannelId)) {
        scheduleHeroUpdate(activeChannelId, true);
        return activeChannelId;
      }
      const fallbackId = canaisFiltrados[0].id;
      scheduleHeroUpdate(fallbackId, true);
      return fallbackId;
    });
  }, [isOpen, isMobileInline, canaisFiltrados, activeChannelId, scheduleHeroUpdate]);

  // Ao abrir a aba ou voltar do player, restaura o foco no canal em reprodução (ou no primeiro)
  useEffect(() => {
    if (!isOpen && !isMobileInline) return;
    try { window.scrollTo(0, 0); } catch { /* no-op */ }
    if (canaisFiltrados.length === 0) return;

    const targetId =
      (activeChannelId && canaisFiltrados.some((c) => c.id === activeChannelId) ? activeChannelId : null) ??
      (focusedChannelId && canaisFiltrados.some((c) => c.id === focusedChannelId) ? focusedChannelId : null) ??
      canaisFiltrados[0]?.id ??
      null;

    if (!targetId) return;
    const targetIdx = Math.max(0, canaisFiltrados.findIndex((c) => c.id === targetId));
    setScrollCenterIndex(targetIdx);
    setFocusedChannelId(targetId);
    scheduleHeroUpdate(targetId, true);

    const timer = window.setTimeout(() => {
      const cardEl = railRef.current?.querySelector<HTMLElement>(`.channel-card[data-channel-id="${targetId}"]`);
      if (cardEl) {
        cardEl.focus({ preventScroll: true });
        cardEl.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
    // Intencionalmente dispara ao abrir/voltar do player ou quando a lista carrega pela primeira vez
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isMobileInline, channels.length > 0]);

  const focusedIndex = useMemo(() => {
    if (!focusedChannelId) return 0;
    const idx = canaisFiltrados.findIndex((c) => c.id === focusedChannelId);
    return idx >= 0 ? idx : 0;
  }, [canaisFiltrados, focusedChannelId]);

  const focusedIndexRef = useRef(focusedIndex);
  focusedIndexRef.current = focusedIndex;

  // Janela virtualizada quando > 300 canais (±10 cards além da janela visível, placeholder com largura exata)
  // Ancorada em scrollCenterIndex para que passar o mouse nunca desloque o trilho sozinho
  const isVirtualized = canaisFiltrados.length > VIRTUAL_THRESHOLD;
  const cardStepPx = useMemo(() => {
    if (isMobileViewport) return 130 + 16; // 130px card + 16px gap
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const cardW = Math.min(220, Math.max(160, Math.round(vw * 0.14)));
    return cardW + 16;
  }, [isMobileViewport]);

  const { startIndex, endIndex, leftSpacerWidth, rightSpacerWidth } = useMemo(() => {
    const total = canaisFiltrados.length;
    if (!isVirtualized) {
      return { startIndex: 0, endIndex: total, leftSpacerWidth: 0, rightSpacerWidth: 0 };
    }
    const anchor = Math.min(total - 1, Math.max(0, scrollCenterIndex));
    const start = Math.max(0, anchor - VISIBLE_WINDOW_RADIUS);
    const end = Math.min(total, anchor + VISIBLE_WINDOW_RADIUS + 1);
    const leftW = start > 0 ? start * cardStepPx - 16 : 0;
    const rightCount = total - end;
    const rightW = rightCount > 0 ? rightCount * cardStepPx - 16 : 0;
    return { startIndex: start, endIndex: end, leftSpacerWidth: leftW, rightSpacerWidth: rightW };
  }, [canaisFiltrados.length, isVirtualized, scrollCenterIndex, cardStepPx]);

  const visibleChannels = useMemo(
    () => (isVirtualized ? canaisFiltrados.slice(startIndex, endIndex) : canaisFiltrados),
    [canaisFiltrados, isVirtualized, startIndex, endIndex]
  );

  // Centraliza o card focado APENAS quando o foco muda via teclado/D-pad (nunca ao passar o mouse)
  useEffect(() => {
    if (!shouldCenterOnFocusRef.current || !focusedChannelId || !railRef.current) return;
    shouldCenterOnFocusRef.current = false;
    const el = railRef.current.querySelector<HTMLElement>(`.channel-card[data-channel-id="${focusedChannelId}"]`);
    if (!el) return;
    if (document.activeElement !== el && railRef.current.contains(document.activeElement)) {
      el.focus({ preventScroll: true });
    }
    el.scrollIntoView({
      block: 'nearest',
      inline: 'center',
      behavior: 'auto',
    });
  }, [focusedChannelId]);

  const handleRailScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      if (!isVirtualized) return;
      const idx = Math.round(e.currentTarget.scrollLeft / cardStepPx);
      setScrollCenterIndex((prev) => (Math.abs(prev - idx) >= 2 ? idx : prev));
    },
    [isVirtualized, cardStepPx]
  );

  // Botões de seta (‹ / ›) para rolar o trilho manualmente para esquerda ou direita
  const scrollRailByDirection = useCallback(
    (dir: -1 | 1, _smooth = true) => {
      const rail = railRef.current;
      if (!rail) return;
      shouldCenterOnFocusRef.current = false;
      const step = Math.max(cardStepPx * 3, Math.round(rail.clientWidth * 0.65));
      const nextScrollLeft = Math.max(0, rail.scrollLeft + dir * step);
      if (isVirtualized) {
        const nextCenter = Math.min(
           Math.max(0, canaisFiltrados.length - 1),
          Math.max(0, Math.round(nextScrollLeft / cardStepPx))
        );
        setScrollCenterIndex(nextCenter);
      }
      rail.scrollBy({ left: dir * step, behavior: 'auto' });
    },
    [cardStepPx, isVirtualized, canaisFiltrados.length]
  );

  const stopHoldScroll = useCallback(() => {
    if (holdScrollIntervalRef.current !== null) {
      window.clearInterval(holdScrollIntervalRef.current);
      holdScrollIntervalRef.current = null;
    }
  }, []);

  const startHoldScroll = useCallback(
    (dir: -1 | 1) => {
      stopHoldScroll();
      scrollRailByDirection(dir, true);
      holdScrollIntervalRef.current = window.setInterval(() => {
        scrollRailByDirection(dir, true);
      }, 280);
    },
    [scrollRailByDirection, stopHoldScroll]
  );

  useEffect(() => {
    return () => stopHoldScroll();
  }, [stopHoldScroll]);

  const handleFocusCard = useCallback(
    (channel: Channel, isRepeat: boolean) => {
      lastKeyRepeatRef.current = isRepeat;
      setFocusedChannelId(channel.id);
      scheduleHeroUpdate(channel.id, !isRepeat);
    },
    [scheduleHeroUpdate]
  );

  const handleHoverCard = useCallback(
    (channel: Channel) => {
      // Hover do mouse: atualiza apenas o destaque visual e o Hero, SEM rolar o trilho sozinho
      shouldCenterOnFocusRef.current = false;
      lastKeyRepeatRef.current = false;
      setFocusedChannelId(channel.id);
      scheduleHeroUpdate(channel.id, false);
    },
    [scheduleHeroUpdate]
  );

  // Navegação D-pad / Teclado no trilho: ←/→ percorre o trilho, ↑ vai aos filtros, Enter/OK toca o canal
  const handleRailKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (canaisFiltrados.length === 0) return;

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        lastKeyRepeatRef.current = e.repeat;
        shouldCenterOnFocusRef.current = true;
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = Math.min(canaisFiltrados.length - 1, Math.max(0, focusedIndexRef.current + delta));
        focusedIndexRef.current = nextIdx;
        setScrollCenterIndex(nextIdx);
        const nextChannel = canaisFiltrados[nextIdx];
        if (nextChannel) {
          setFocusedChannelId(nextChannel.id);
          scheduleHeroUpdate(nextChannel.id, false);
        }
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        const activeFilterBtn =
          filtersRef.current?.querySelector<HTMLElement>('.live-filter-pill.is-active') ??
          filtersRef.current?.querySelector<HTMLElement>('.live-filter-pill');
        if (activeFilterBtn) {
          activeFilterBtn.focus();
          activeFilterBtn.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
        }
        return;
      }

      if (e.key === 'ArrowDown') {
        // Sem fuga para fora do trilho
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const currentChannel = canaisFiltrados[focusedIndex];
        if (currentChannel) {
          onSelectChannel(currentChannel);
        }
      }
    },
    [canaisFiltrados, focusedIndex, onSelectChannel, scheduleHeroUpdate]
  );

  // Navegação D-pad / Teclado nos filtros: ←/→ percorre pílulas, ↓ volta ao trilho
  const handleFiltersKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const idx = categorias.indexOf(categoriaAtiva);

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = Math.min(categorias.length - 1, Math.max(0, idx + delta));
        const nextCat = categorias[nextIdx];
        if (nextCat && nextCat !== categoriaAtiva) {
          setCategoriaAtiva(nextCat);
          window.setTimeout(() => {
            const btn = filtersRef.current?.querySelector<HTMLElement>(`[data-filter-cat="${nextCat}"]`);
            btn?.focus();
            btn?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
          }, 0);
        }
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        const targetId = focusedChannelId ?? canaisFiltrados[0]?.id;
        const cardEl =
          (targetId && railRef.current?.querySelector<HTMLElement>(`.channel-card[data-channel-id="${targetId}"]`)) ||
          railRef.current?.querySelector<HTMLElement>('.channel-card');
        if (cardEl) {
          cardEl.focus({ preventScroll: true });
          cardEl.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'auto' });
        }
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        backBtnRef.current?.focus();
      }
    },
    [categorias, categoriaAtiva, focusedChannelId, canaisFiltrados]
  );

  // Fecha no Esc se houver um canal tocando por baixo (ou volta à tela anterior); e garante que setas/Enter funcionem mesmo se o foco estiver no body
  useEffect(() => {
    if (!isOpen && !isMobileInline) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!isMobileInline && hasActivePlayer) {
          onClose();
        } else if (onBack) {
          onBack();
        }
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      const inFilters = Boolean(active && filtersRef.current?.contains(active));
      const inRail = Boolean(active && railRef.current?.contains(active));
      const inBackBtn = Boolean(active && active === backBtnRef.current);

      if (inFilters || inRail || inBackBtn) return; // já tratado pelos handlers diretos

      if (e.key === 'Enter' || e.keyCode === 13) {
        const curChannel = canaisFiltrados[focusedIndexRef.current] || (focusedChannelId ? canaisFiltrados.find(c => c.id === focusedChannelId) : null) || canaisFiltrados[0];
        if (curChannel) {
          e.preventDefault();
          onSelectChannel(curChannel);
          return;
        }
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (canaisFiltrados.length === 0) return;
        e.preventDefault();
        lastKeyRepeatRef.current = e.repeat;
        shouldCenterOnFocusRef.current = true;
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = Math.min(canaisFiltrados.length - 1, Math.max(0, focusedIndexRef.current + delta));
        focusedIndexRef.current = nextIdx;
        setScrollCenterIndex(nextIdx);
        const nextChannel = canaisFiltrados[nextIdx];
        if (nextChannel) {
          setFocusedChannelId(nextChannel.id);
          scheduleHeroUpdate(nextChannel.id, false);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const activeFilterBtn =
          filtersRef.current?.querySelector<HTMLElement>('.live-filter-pill.is-active') ??
          filtersRef.current?.querySelector<HTMLElement>('.live-filter-pill');
        activeFilterBtn?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const cardEl =
          (focusedChannelId && railRef.current?.querySelector<HTMLElement>(`.channel-card[data-channel-id="${focusedChannelId}"]`)) ||
          railRef.current?.querySelector<HTMLElement>('.channel-card');
        cardEl?.focus({ preventScroll: true });
      } else if (e.key === 'Enter') {
        const currentChannel = canaisFiltrados[focusedIndex];
        if (currentChannel) {
          e.preventDefault();
          onSelectChannel(currentChannel);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isMobileInline, hasActivePlayer, onClose, onBack, canaisFiltrados, focusedIndex, focusedChannelId, onSelectChannel, scheduleHeroUpdate]);

  // Fecha menu de contexto ao clicar fora
  useEffect(() => {
    const handleOutsideClick = () => setMenuContexto(null);
    if (menuContexto) {
      window.addEventListener('click', handleOutsideClick);
      return () => window.removeEventListener('click', handleOutsideClick);
    }
  }, [menuContexto]);

  const handleContextMenu = useCallback((e: React.MouseEvent, channel: Channel) => {
    e.preventDefault();
    e.stopPropagation();
    setMenuContexto({
      x: Math.min(e.clientX, window.innerWidth - 240),
      y: Math.min(e.clientY, window.innerHeight - 200),
      channel,
    });
  }, []);

  // Dados do canal em destaque no HERO (derivados em memória)
  const heroChannel = useMemo(() => {
    const id = heroChannelId ?? focusedChannelId ?? activeChannelId;
    return channels.find((c) => c.id === id) ?? canaisFiltrados[0] ?? channels[0] ?? null;
  }, [channels, canaisFiltrados, heroChannelId, focusedChannelId, activeChannelId]);

  const heroEpg = useMemo(() => {
    void epgTick;
    return heroChannel ? getCurrentProgram(heroChannel.id) : null;
  }, [heroChannel, epgTick]);

  const heroProgram = heroEpg?.current ?? null;
  const heroProgramImage = heroProgram?.thumbnail || null;
  const heroProgress = useMemo(
    () => (heroProgram ? calcProgressPct(heroProgram, nowMs) : heroEpg?.progress ?? 0),
    [heroProgram, heroEpg, nowMs]
  );

  // Reseta estado de falha de imagem quando muda o canal/programa do Hero
  useEffect(() => {
    setHeroImgFailed(false);
    setHeroLogoFailed(false);
  }, [heroChannel?.id, heroProgramImage]);

  // Mapa rápido de título do programa atual por canal para a legenda "Passando agora: {programa}"
  const programTitlesByChannel = useMemo(() => {
    void epgTick;
    const map = new Map<string, string>();
    for (const ch of visibleChannels) {
      const prog = getCurrentProgram(ch.id);
      map.set(ch.id, prog?.current?.title || 'Programação ao vivo');
    }
    return map;
  }, [visibleChannels, epgTick]);

  if (!isOpen && !isMobileInline) return null;

  return (
    <section
      className="live-channels-view"
      aria-label="Canais ao Vivo"
      onClick={(e) => e.stopPropagation()}
    >
      {/* 1. HERO (45-55% altura em >=769px, 35-40vh em <=768px) */}
      <div className="live-hero">
        <div className="live-hero-backdrop" aria-hidden="true">
          {heroProgramImage && !heroImgFailed ? (
            <img
              src={heroProgramImage}
              alt=""
              className="live-hero-bg-image"
              decoding="async"
              onError={() => setHeroImgFailed(true)}
            />
          ) : (
            <div className="live-hero-bg-fallback">
              {heroChannel?.logo && !heroLogoFailed && (
                <img
                  src={heroChannel.logo}
                  alt=""
                  className="live-hero-bg-logo-watermark"
                  decoding="async"
                  width={220}
                  height={120}
                  onError={() => setHeroLogoFailed(true)}
                />
              )}
            </div>
          )}
          <div className="live-hero-gradient" />
        </div>

        {/* Barra superior de retorno (Voltar / Voltar ao Player) */}
        <div className="live-top-actions">
          <button
            ref={backBtnRef}
            type="button"
            className="focusable live-back-btn"
            data-focusable="true"
            aria-label="Voltar"
            onClick={() => (onBack ? onBack() : onClose())}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                e.stopPropagation();
                const activeFilterBtn =
                  filtersRef.current?.querySelector<HTMLElement>('.live-filter-pill.is-active') ??
                  filtersRef.current?.querySelector<HTMLElement>('.live-filter-pill');
                activeFilterBtn?.focus();
              }
            }}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5" />
              <path d="m12 19-7-7 7-7" />
            </svg>
            <span>Voltar</span>
          </button>

          {hasActivePlayer && !isMobileInline && (
            <button
              type="button"
              className="focusable live-back-btn live-close-player-btn"
              data-focusable="true"
              aria-label="Voltar ao canal em reprodução"
              onClick={onClose}
            >
              <span>Voltar ao Player</span>
            </button>
          )}
        </div>

        {/* Seletor de Tela quando em Multi-Tela */}
        {isMultiScreen && onSelectSide && (
          <div className="live-multiscreen-bar" role="tablist" aria-label="Escolher tela para o canal">
            <button
              type="button"
              className={`live-multiscreen-btn ${activeSide === 'primary' ? 'is-active' : ''}`}
              onClick={() => onSelectSide('primary')}
            >
              Tela 1
            </button>
            <button
              type="button"
              className={`live-multiscreen-btn ${activeSide === 'secondary' ? 'is-active' : ''}`}
              onClick={() => onSelectSide('secondary')}
            >
              Tela 2 {!hasSecondChannel ? '(escolher)' : ''}
            </button>
          </div>
        )}

        {/* Canto inferior esquerdo do HERO */}
        <div className="live-hero-content">
          <div className="live-hero-meta-row">
            <span className="live-hero-badge">
              <span className="live-hero-pulse-dot" aria-hidden="true" />
              AO VIVO
            </span>

            {heroChannel && (
              <div className="live-hero-channel-pill">
                {heroChannel.logo && !heroLogoFailed && (
                  <img
                    src={heroChannel.logo}
                    alt={heroChannel.name}
                    className="live-hero-channel-logo"
                    loading="lazy"
                    decoding="async"
                    width={56}
                    height={28}
                    onError={() => setHeroLogoFailed(true)}
                  />
                )}
                <span className="live-hero-channel-name">{heroChannel.name}</span>
              </div>
            )}
          </div>

          <h1 className="live-hero-program-title">
            {heroProgram?.title || heroChannel?.name || 'Programação ao vivo'}
          </h1>

          {heroProgram?.description && (
            <p className="live-hero-program-desc">{heroProgram.description}</p>
          )}

          <div
            className="live-hero-progress-track"
            role="progressbar"
            aria-valuenow={Math.round(heroProgress)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progresso do programa atual"
          >
            <div
              className="live-hero-progress-fill"
              style={{ width: `${heroProgress}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2. FILTROS: carrossel horizontal de pílulas */}
      <div className="live-filters-section">
        <div
          ref={filtersRef}
          className="live-filters-carousel"
          role="tablist"
          aria-label="Categorias de canais"
          onKeyDown={handleFiltersKeyDown}
        >
          {categorias.map((cat) => {
            const ativa = categoriaAtiva === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={ativa}
                data-focusable="true"
                data-filter-cat={cat}
                tabIndex={ativa ? 0 : -1}
                className={`focusable live-filter-pill ${ativa ? 'is-active' : ''}`}
                onClick={() => setCategoriaAtiva(cat)}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. TRILHO DE CANAIS: UMA linha horizontal, sem grid, sem quebra de linha + setas laterais */}
      <div className="live-rail-section">
        {canaisFiltrados.length === 0 ? (
          <div className="live-rail-empty">Nenhum canal nesta categoria.</div>
        ) : (
          <div className="live-rail-wrapper">
            <button
              type="button"
              className="live-rail-arrow live-rail-arrow-left"
              aria-label="Rolar lista para a esquerda"
              onMouseDown={() => startHoldScroll(-1)}
              onMouseUp={stopHoldScroll}
              onMouseLeave={stopHoldScroll}
              onClick={() => scrollRailByDirection(-1, true)}
            >
              ‹
            </button>

            <div
              ref={railRef}
              className="live-channels-rail"
              role="region"
              aria-label="Trilho de canais ao vivo"
              onKeyDown={handleRailKeyDown}
              onScroll={handleRailScroll}
            >
              {leftSpacerWidth > 0 && (
                <div
                  className="channel-rail-spacer"
                  style={{ width: `${leftSpacerWidth}px` }}
                  aria-hidden="true"
                />
              )}

              {visibleChannels.map((channel) => (
                <ChannelCardItem
                  key={channel.id}
                  channel={channel}
                  isFocused={channel.id === focusedChannelId}
                  isPlaying={channel.id === activeChannelId}
                  programTitle={programTitlesByChannel.get(channel.id) || 'Programação ao vivo'}
                  onFocusCard={handleFocusCard}
                  onHoverCard={handleHoverCard}
                  onSelect={onSelectChannel}
                  onContextMenu={handleContextMenu}
                />
              ))}

              {rightSpacerWidth > 0 && (
                <div
                  className="channel-rail-spacer"
                  style={{ width: `${rightSpacerWidth}px` }}
                  aria-hidden="true"
                />
              )}
            </div>

            <button
              type="button"
              className="live-rail-arrow live-rail-arrow-right"
              aria-label="Rolar lista para a direita"
              onMouseDown={() => startHoldScroll(1)}
              onMouseUp={stopHoldScroll}
              onMouseLeave={stopHoldScroll}
              onClick={() => scrollRailByDirection(1, true)}
            >
              ›
            </button>
          </div>
        )}
      </div>

      {/* Menu de Contexto (botão direito: fontes e favoritos) */}
      {menuContexto && (
        <div
          className="painel-menu-contexto"
          style={{ top: menuContexto.y, left: menuContexto.x }}
          onClick={(e) => e.stopPropagation()}
        >
          {menuContexto.channel.sources && menuContexto.channel.sources.length > 1 && (
            <div className="painel-menu-item-com-submenu">
              <div className="painel-menu-item">
                <span>Escolher Fonte</span>
                <span className="painel-menu-seta">›</span>
              </div>
              <div className="painel-submenu">
                {menuContexto.channel.sources.map((src, sIdx) => {
                  let host = '';
                  try { host = new URL(src.url).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
                  const rotulo = [
                    src.name || `Fonte ${sIdx + 1}`,
                    src.quality && src.quality !== 'Qualidade não informada' ? src.quality : null,
                    host,
                  ].filter(Boolean).join(' · ');

                  return (
                    <button
                      key={src.url + sIdx}
                      className="painel-submenu-item"
                      onClick={() => {
                        onSelectVariant?.(menuContexto.channel, sIdx);
                        setMenuContexto(null);
                      }}
                    >
                      {rotulo}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            className="painel-menu-item"
            onClick={() => {
              onToggleFavorite(menuContexto.channel.id);
              setMenuContexto(null);
            }}
          >
            {favorites.includes(menuContexto.channel.id) ? 'Remover dos favoritos' : 'Favoritar'}
          </button>

          {isMultiScreen && onOpenOtherScreen && (
            <button
              className="painel-menu-item"
              onClick={() => {
                onOpenOtherScreen(menuContexto.channel);
                setMenuContexto(null);
              }}
            >
              {activeSide === 'secondary' ? 'Abrir na Tela 1' : 'Abrir na Tela 2'}
            </button>
          )}
        </div>
      )}
    </section>
  );
});
