/**
 * Preferências do visual: qual visual (o novo, baseado na edição TV do
 * IPTVnator, ou o atual) e, no novo, o tema (escuro ou claro).
 *
 * - Visual novo: classe `vn` no <html>. É o padrão; o atual volta com
 *   Ajustes > Visual > Atual (localStorage `fidalgo-visual-novo = '0'`).
 * - Tema claro: classe `vn-claro` junto com `vn` (localStorage
 *   `fidalgo-tema = 'claro'`). O CSS claro é gerado por
 *   scripts/gerar-tema-claro.mjs a partir do escuro.
 *
 * Importado cedo em `main.tsx`: as classes entram antes da primeira pintura,
 * sem piscar o visual errado.
 */
import { useSyncExternalStore } from 'react';

const CHAVE_VISUAL = 'fidalgo-visual-novo';
const CHAVE_TEMA = 'fidalgo-tema';
const EVENTO = 'fidalgo-visual-mudou';

function lerItem(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function gravarItem(chave: string, valor: string | null): void {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, valor);
  } catch { /* sem armazenamento: vale só nesta visita */ }
}

/** O visual novo é o padrão: só o '0' explícito (Ajustes > Visual > Atual) volta ao atual. */
function lerNovo(): boolean {
  return lerItem(CHAVE_VISUAL) !== '0';
}

function lerClaro(): boolean {
  return lerItem(CHAVE_TEMA) === 'claro';
}

function aplicar(): void {
  if (typeof document === 'undefined') return;
  const html = document.documentElement.classList;
  const novo = lerNovo();
  html.toggle('vn', novo);
  html.toggle('vn-claro', novo && lerClaro());
}

function avisar(): void {
  aplicar();
  window.dispatchEvent(new Event(EVENTO));
}

export function visualNovoLigado(): boolean {
  return lerNovo();
}

export function definirVisualNovo(ligado: boolean): void {
  gravarItem(CHAVE_VISUAL, ligado ? '1' : '0');
  avisar();
}

export function definirTemaClaro(claro: boolean): void {
  gravarItem(CHAVE_TEMA, claro ? 'claro' : 'escuro');
  avisar();
}

function assinar(aviso: () => void): () => void {
  const porStorage = (e: StorageEvent) => {
    if (e.key === CHAVE_VISUAL || e.key === CHAVE_TEMA) { aplicar(); aviso(); }
  };
  window.addEventListener(EVENTO, aviso);
  window.addEventListener('storage', porStorage);
  return () => {
    window.removeEventListener(EVENTO, aviso);
    window.removeEventListener('storage', porStorage);
  };
}

/** Se o visual novo está ligado; redesenha quem usa quando muda. */
export function useVisualNovo(): boolean {
  return useSyncExternalStore(assinar, lerNovo, () => true);
}

/** Se o tema claro do visual novo está escolhido. */
export function useTemaClaro(): boolean {
  return useSyncExternalStore(assinar, lerClaro, () => false);
}

aplicar();
