/**
 * Uma origem de reprodução do canal.
 *
 * O catálogo publicado guarda mais que o endereço: o Referer e o User-Agent que
 * certos CDNs exigem, e a chave ClearKey das fontes DASH. Um M3U não tem onde
 * guardar nada disso, e é por isso que o campo `url` sozinho não basta.
 */
export interface ChannelSource {
  url: string;
  quality?: string;
  /** O que diferencia a fonte das outras do canal ("Temporada 3"), quando o catálogo sabe. */
  name?: string;
  referer?: string;
  userAgent?: string;
  /** KID do ClearKey, em hexadecimal. */
  keyId?: string;
  /** Chave do ClearKey, em hexadecimal. */
  key?: string;
}

export interface Channel {
  id: string;
  name: string;
  /** Primeira fonte, mantida para quem só sabe ler um endereço. */
  url: string;
  logo?: string;
  category?: string;
  channelNumber?: number;
  /** Todas as fontes, na ordem de preferência. */
  sources?: ChannelSource[];
  /** Identificador do canal no guia XMLTV (tvg-id / epg_channel_id), quando a origem informa. */
  epgId?: string;
  /** De onde o canal veio, quando não é da lista principal (ex.: `xtream:<idDaConta>`). */
  origem?: string;
  /** Categoria marcada como adulta pela origem: só aparece com o controle parental liberado. */
  restrito?: boolean;
  /**
   * Programação passada disponível (catchup/timeshift). `modelo` é o endereço
   * com `{inicio}` (AAAA-MM-DD:HH-MM, horário do servidor) e `{duracao}` (minutos).
   */
  arquivo?: { dias: number; modelo: string };
  /**
   * Presente quando este "canal" é um programa que já passou (catchup), montado
   * por `services/catchup.ts`. O player trata como gravação: sem perseguir a
   * borda ao vivo (zero delay), que pularia trechos do programa.
   */
  gravado?: { canalId: string; titulo: string; inicio: number; fim: number };
}

export interface PlayerState {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  isFullscreen: boolean;
  isMirrored: boolean;
  isTheaterMode: boolean;
  isPiP: boolean;
  isLoading: boolean;
  error: string | null;
}
