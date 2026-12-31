/**
 * Catchup / timeshift: assistir um programa que já passou (ou o que está no
 * ar, desde o começo), nos canais cuja origem guarda a programação passada.
 *
 * O programa vira um "canal" temporário com o endereço da gravação e a marca
 * `gravado`, e toca pelo caminho normal do player de canais — que, vendo a
 * marca, desliga o zero delay e o modo ao vivo.
 *
 * Cada origem sabe montar o próprio endereço (o Xtream usa o horário local do
 * servidor, por exemplo) e se registra aqui. Sem provedor que entenda o canal,
 * vale o `arquivo.modelo` genérico, com o horário em UTC.
 */
import type { Channel, ChannelSource } from '../types/channel';
import type { Program } from '../types/epg';

/** Fontes da gravação do canal entre `inicio` e `fim` (ms), ou nulo se o provedor não cuida deste canal. */
export type ProvedorDeArquivo = (canal: Channel, inicio: number, fim: number) => ChannelSource[] | null;

const provedores: ProvedorDeArquivo[] = [];
const DIA_MS = 24 * 60 * 60 * 1000;
/** Programa que começou há menos que isto ainda não tem o que voltar. */
const MINIMO_MS = 60 * 1000;

export function registrarProvedorDeArquivo(provedor: ProvedorDeArquivo): void {
  provedores.push(provedor);
}

function dois(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** `AAAA-MM-DD:HH-MM` de um instante, com um deslocamento de fuso (ms) já somado. */
export function formatarInicio(ms: number, fusoMs = 0): string {
  const d = new Date(ms + fusoMs);
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}-${dois(d.getUTCDate())}:${dois(d.getUTCHours())}-${dois(d.getUTCMinutes())}`;
}

export function duracaoEmMinutos(inicio: number, fim: number): number {
  return Math.max(1, Math.ceil((fim - inicio) / 60_000));
}

/** O canal guarda o passado e o programa está dentro da janela (já começou, e não antes de `dias`). */
export function temArquivo(canal: Channel, programa: Program, agora: number): boolean {
  if (!canal.arquivo || canal.gravado) return false;
  const inicio = programa.startTime.getTime();
  return inicio <= agora - MINIMO_MS && inicio >= agora - canal.arquivo.dias * DIA_MS;
}

function fontesGenericas(canal: Channel, inicio: number, fim: number): ChannelSource[] | null {
  if (!canal.arquivo?.modelo) return null;
  const url = canal.arquivo.modelo
    .replace('{inicio}', formatarInicio(inicio))
    .replace('{duracao}', String(duracaoEmMinutos(inicio, fim)));
  return [{ url, name: 'Gravação' }];
}

/**
 * O programa como canal tocável. Nulo quando o canal não tem passado
 * guardado para esse horário.
 */
export function canalDoPrograma(canal: Channel, programa: Program, agora: number): Channel | null {
  if (!temArquivo(canal, programa, agora)) return null;
  const inicio = programa.startTime.getTime();
  // Programa ainda no ar: a gravação vai até onde ele terminar.
  const fim = programa.endTime.getTime();
  let fontes: ChannelSource[] | null = null;
  for (const p of provedores) { fontes = p(canal, inicio, fim); if (fontes) break; }
  if (!fontes) fontes = fontesGenericas(canal, inicio, fim);
  if (!fontes?.length) return null;
  return {
    id: `${canal.id}~gravado~${inicio}`,
    name: `${canal.name} · ${programa.title}`,
    url: fontes[0].url,
    logo: canal.logo,
    category: canal.category,
    sources: fontes,
    origem: canal.origem,
    restrito: canal.restrito,
    gravado: { canalId: canal.id, titulo: programa.title, inicio, fim },
  };
}
