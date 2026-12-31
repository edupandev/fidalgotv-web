// Polyfills leves e direcionados para navegadores de TV (Chromium 68+ em webOS / Tizen)
// Sem carregar 'core-js/stable' inteiro (que adicionava ~400KB e deixava chamadas de Array/Promise 3x mais lentas).
import ResizeObserverPolyfill from 'resize-observer-polyfill';
import smoothscroll from 'smoothscroll-polyfill';

/* eslint-disable @typescript-eslint/no-explicit-any */

// 1. globalThis
if (typeof (window as any).globalThis === 'undefined') {
  (window as any).globalThis = window;
}

// 2. queueMicrotask
if (typeof (window as any).queueMicrotask !== 'function') {
  (window as any).queueMicrotask = (fn: () => void) =>
    Promise.resolve().then(fn).catch((err) => setTimeout(() => { throw err; }, 0));
}

// 3. Array.prototype.flat e flatMap
if (!Array.prototype.flat) {
  (Array.prototype as any).flat = function(depth = 1) {
    const d = Math.floor(depth);
    if (d <= 0) return (this as any).slice();
    return (this as any).reduce((acc: any[], val: any) =>
      acc.concat(Array.isArray(val) ? (d > 1 ? (val as any).flat(d - 1) : val) : val), []);
  };
}
if (!Array.prototype.flatMap) {
  (Array.prototype as any).flatMap = function(callback: any, thisArg?: any) {
    return (this as any).map(callback, thisArg).flat();
  };
}

// 4. Array.prototype.at
if (!Array.prototype.at) {
  Array.prototype.at = function(index: number) {
    const k = index >= 0 ? index : this.length + index;
    return (k < 0 || k >= this.length) ? undefined : this[k];
  };
}

// 5. Object.fromEntries
if (!(Object as any).fromEntries) {
  (Object as any).fromEntries = function(entries: Iterable<readonly [PropertyKey, any]>) {
    const obj: Record<string, any> = {};
    for (const [k, v] of entries) {
      obj[k as string] = v;
    }
    return obj;
  };
}

// 6. Object.hasOwn
if (!(Object as any).hasOwn) {
  (Object as any).hasOwn = function(obj: any, prop: PropertyKey) {
    return Object.prototype.hasOwnProperty.call(obj, prop);
  };
}

// 7. String.prototype.replaceAll
if (!String.prototype.replaceAll) {
  String.prototype.replaceAll = function(searchValue: any, replaceValue: any) {
    if (searchValue instanceof RegExp) {
      if (!searchValue.global) {
        throw new TypeError('String.prototype.replaceAll called with a non-global RegExp');
      }
      return this.replace(searchValue, replaceValue);
    }
    return this.split(searchValue).join(replaceValue);
  };
}

// 8. Promise.allSettled
if (!Promise.allSettled) {
  Promise.allSettled = function<T>(promises: Iterable<T | PromiseLike<T>>): Promise<any> {
    return Promise.all(
      Array.from(promises).map((p) =>
        Promise.resolve(p).then(
          (value) => ({ status: 'fulfilled', value }),
          (reason) => ({ status: 'rejected', reason }),
        ),
      ),
    );
  };
}

// 9. DOM polyfills (ResizeObserver, smoothscroll, closest)
type JanelaComObservador = Window & { ResizeObserver?: unknown };
if (!(window as JanelaComObservador).ResizeObserver) (window as JanelaComObservador).ResizeObserver = ResizeObserverPolyfill;
smoothscroll.polyfill();

if (!Element.prototype.matches) {
  const p = Element.prototype as Element & { webkitMatchesSelector?: (s: string) => boolean };
  (Element.prototype as { matches: unknown }).matches = p.webkitMatchesSelector;
}
const subirAte = (el: Element | null, seletor: string): Element | null => {
  for (; el; el = el.parentElement) if (el.matches(seletor)) return el;
  return null;
};
if (!Element.prototype.closest) {
  Element.prototype.closest = function closest(this: Element, seletor: string) {
    return subirAte(this, seletor);
  } as typeof Element.prototype.closest;
}

// 10. aspect-ratio (Chrome 88): sem ele as capas ficavam com altura zero nas TVs de até 2021.
const PROPORCOES: Array<[string, number]> = [
  ['.cartao-capa-img', 3 / 2], ['.vod-card-poster-thumb', 3 / 2], ['.vod-card-ver-todos-thumb', 3 / 2],
  ['.nov-capa', 3 / 2], ['.vod-ep-thumb', 9 / 16], ['.eg-detalhes-imagem', 9 / 16],
];
const temAspectRatio = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('aspect-ratio', '1 / 1');
if (!temAspectRatio) {
  let agendado = 0;
  const ajustar = () => {
    agendado = 0;
    for (const [seletor, proporcao] of PROPORCOES) {
      const elementos = document.querySelectorAll<HTMLElement>(seletor);
      for (let i = 0; i < elementos.length; i++) {
        const el = elementos[i];
        const largura = el.offsetWidth;
        if (largura > 0) el.style.height = `${Math.round(largura * proporcao)}px`;
      }
    }
  };
  const pedir = () => { if (!agendado) agendado = window.setTimeout(ajustar, 120); };
  const iniciar = () => {
    new MutationObserver(pedir).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', pedir);
    pedir();
  };
  if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
}
