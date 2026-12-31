/**
 * Lembretes de programas (pacote 2 do ynotv: "Watchlist & Reminders — auto-swaps
 * to a channel when a program goes live"). Reescrito para o FidalGO.
 *
 * O lembrete é marcado no guia, num programa que ainda vai começar. O aviso
 * (components/AvisoLembretes.tsx) aparece um minuto antes e, na hora, troca
 * para o canal sozinho se a troca automática estiver ligada.
 *
 * Fica no localStorage do aparelho; lembrete de programa que já acabou é
 * descartado sozinho.
 */
import { useSyncExternalStore } from 'react';

export interface Lembrete {
  /** canalId + início: o mesmo programa não vira dois lembretes. */
  id: string;
  canalId: string;
  canalNome: string;
  titulo: string;
  inicio: number;
  fim: number;
  /** Já avisou (o aviso de um minuto antes) / já trocou de canal. */
  avisado?: boolean;
  trocado?: boolean;
}

const CHAVE = 'fidalgo-lembretes';
const CHAVE_TROCA = 'fidalgo-lembretes-troca-automatica';
const EVENTO = 'fidalgo-lembretes-mudou';

export function idDoLembrete(canalId: string, inicio: number): string {
  return `${canalId}@${inicio}`;
}

function ler(): Lembrete[] {
  try {
    const bruto = localStorage.getItem(CHAVE);
    const lista = bruto ? (JSON.parse(bruto) as Lembrete[]) : [];
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

let cache: Lembrete[] | null = null;

function gravar(lista: Lembrete[]): void {
  // Programa que acabou não precisa mais de lembrete.
  const agora = Date.now();
  const vivos = lista.filter((l) => l.fim > agora).sort((a, b) => a.inicio - b.inicio);
  try { localStorage.setItem(CHAVE, JSON.stringify(vivos)); } catch { /* sem armazenamento: vale nesta visita */ }
  cache = vivos;
  window.dispatchEvent(new Event(EVENTO));
}

export function listar(): Lembrete[] {
  if (!cache) cache = ler().filter((l) => l.fim > Date.now());
  return cache;
}

export function temLembrete(canalId: string, inicio: number): boolean {
  const id = idDoLembrete(canalId, inicio);
  return listar().some((l) => l.id === id);
}

export function adicionar(dados: Omit<Lembrete, 'id' | 'avisado' | 'trocado'>): void {
  const id = idDoLembrete(dados.canalId, dados.inicio);
  if (listar().some((l) => l.id === id)) return;
  gravar([...listar(), { ...dados, id }]);
}

export function remover(id: string): void {
  gravar(listar().filter((l) => l.id !== id));
}

/** Liga/desliga o lembrete do programa (o botão do guia). Devolve se ficou marcado. */
export function alternar(dados: Omit<Lembrete, 'id' | 'avisado' | 'trocado'>): boolean {
  const id = idDoLembrete(dados.canalId, dados.inicio);
  if (listar().some((l) => l.id === id)) { remover(id); return false; }
  adicionar(dados);
  return true;
}

export function marcar(id: string, mudanca: Partial<Pick<Lembrete, 'avisado' | 'trocado'>>): void {
  gravar(listar().map((l) => (l.id === id ? { ...l, ...mudanca } : l)));
}

/** Troca para o canal sozinho quando o programa começa (padrão: ligada). */
export function trocaAutomatica(): boolean {
  try { return localStorage.getItem(CHAVE_TROCA) !== '0'; } catch { return true; }
}

export function definirTrocaAutomatica(ligada: boolean): void {
  try { localStorage.setItem(CHAVE_TROCA, ligada ? '1' : '0'); } catch { /* sem armazenamento */ }
  window.dispatchEvent(new Event(EVENTO));
}

function assinar(aviso: () => void): () => void {
  const porStorage = (e: StorageEvent) => {
    if (e.key === CHAVE || e.key === CHAVE_TROCA) { cache = null; aviso(); }
  };
  window.addEventListener(EVENTO, aviso);
  window.addEventListener('storage', porStorage);
  return () => {
    window.removeEventListener(EVENTO, aviso);
    window.removeEventListener('storage', porStorage);
  };
}

export function useLembretes(): Lembrete[] {
  return useSyncExternalStore(assinar, listar, listar);
}

export function useTrocaAutomatica(): boolean {
  return useSyncExternalStore(assinar, trocaAutomatica, () => true);
}
