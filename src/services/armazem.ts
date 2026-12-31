/**
 * Armazém de dados grandes no IndexedDB.
 *
 * O localStorage tem cerca de 5 MB e trava a página a cada leitura; uma conta
 * Xtream com 15 mil canais passa disso sozinha. Aqui fica o que é grande e
 * pode ser rebuscado: se o IndexedDB não existir ou falhar (modo privado,
 * TV antiga), tudo devolve vazio e quem chamou busca de novo na rede.
 */

const BANCO = 'fidalgo-armazem';
const VERSAO = 1;
const GAVETA = 'dados';

let aberto: Promise<IDBDatabase | null> | null = null;

function abrir(): Promise<IDBDatabase | null> {
  if (aberto) return aberto;
  aberto = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      const pedido = indexedDB.open(BANCO, VERSAO);
      pedido.onupgradeneeded = () => {
        const db = pedido.result;
        if (!db.objectStoreNames.contains(GAVETA)) db.createObjectStore(GAVETA);
      };
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => resolve(null);
      pedido.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return aberto;
}

/** Lê um valor; nulo quando não existe ou o armazém não está disponível. */
export async function ler<T>(chave: string): Promise<T | null> {
  const db = await abrir();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const pedido = db.transaction(GAVETA, 'readonly').objectStore(GAVETA).get(chave);
      pedido.onsuccess = () => resolve((pedido.result as T | undefined) ?? null);
      pedido.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Grava um valor; devolve falso quando não deu (o dado só não fica guardado). */
export async function gravar(chave: string, valor: unknown): Promise<boolean> {
  const db = await abrir();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(GAVETA, 'readwrite');
      tx.objectStore(GAVETA).put(valor, chave);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function apagar(chave: string): Promise<void> {
  const db = await abrir();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(GAVETA, 'readwrite');
      tx.objectStore(GAVETA).delete(chave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
