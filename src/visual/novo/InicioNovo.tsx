/**
 * Início do visual novo: fundo de cinema com o título em destaque, e as
 * fileiras de sempre (Continue assistindo, Na TV agora, favoritos, destaques
 * do catálogo) com pôsteres e cartões de canal da edição TV.
 *
 * Desenho baseado na edição TV do IPTVnator (libs/tv/feature/src/screens.tsx,
 * Home). MIT License, Copyright (c) 2019-2026 4gray — ver LICENCA-IPTVNATOR.txt.
 * Os dados são os mesmos do Início atual (src/telas/inicioDados.ts).
 */
import { useNavigate } from 'react-router-dom';
import { Abertura } from '../../components/AberturaFidalGo';
import { BarraTopo } from '../../components/BarraTopo';
import { getCurrentProgram } from '../../services/epgService';
import type { ItemDestaque } from '../../services/vodService';
import type { Channel } from '../../types/channel';
import { ROTULO_TIPO, useAbrirVod } from '../../telas/compartilhado';
import type { DadosInicio } from '../../telas/inicioDados';
import {
  CartaoCanalNovo, DestaqueTopo, FileiraNova, FundoCinema, PosterNovo, VazioNovo, type Botao,
} from './componentes';

const etiqueta = (tipo: string) => (ROTULO_TIPO[tipo] ?? 'Título').toUpperCase();
const chave = (i: ItemDestaque) => `${i.tipo}${i.titulo}${i.ano}`;

export function InicioNovo({ dados }: { dados: DadosInicio }) {
  const navigate = useNavigate();
  const abrirVod = useAbrirVod();
  const { links, andamento, noAr, favCanais, vodFav, filas, heroi, itemHeroi, passarSob } = dados;
  const abrirCanal = (c: Channel) => navigate(`/tv/${c.id}`);

  // O destaque é um título começado: o botão principal continua de onde parou.
  const emAndamento = itemHeroi ? andamento.find((a) => a.origem.titulo === itemHeroi.titulo) : undefined;
  const botoes: Botao[] = [];
  if (itemHeroi && emAndamento) {
    botoes.push({ rotulo: 'Continuar assistindo ▷', principal: true, aoClicar: () => abrirVod(itemHeroi) });
    botoes.push({ rotulo: 'Detalhes →', aoClicar: () => abrirVod(itemHeroi) });
  } else if (itemHeroi) {
    botoes.push({ rotulo: 'Explorar título →', principal: true, aoClicar: () => abrirVod(itemHeroi) });
  } else if (links.canais) {
    botoes.push({ rotulo: 'Abrir TV ao vivo →', principal: true, aoClicar: () => navigate('/tv') });
  }

  const nada = !andamento.length && !noAr.length && !favCanais.length && !vodFav.length && !filas.length;

  return (
    <div className="vn-pagina vn-inicio">
      <Abertura />
      <BarraTopo />
      <FundoCinema imagem={heroi ? heroi.fundo || heroi.capa : null} />

      <DestaqueTopo
        chamada={emAndamento ? 'Continue de onde parou' : 'Seu próprio cinema'}
        titulo={heroi?.titulo ?? 'Fique à vontade.'}
        linha={heroi?.selos?.join('  ·  ')}
        texto={heroi?.sinopse || (heroi
          ? undefined
          : 'TV ao vivo, filmes e séries das suas listas. Escolha algo que valha a pena.')}
        botoes={botoes}
      />

      {(!links.canais || !links.filmes) && (
        <VazioNovo>
          <h2>{!links.canais && !links.filmes ? 'Nenhuma lista configurada' : !links.canais ? 'Sem lista de canais' : 'Sem lista de filmes e séries'}</h2>
          <p>Informe o endereço em Ajustes &gt; Listas (ou conecte uma conta Xtream / portal Stalker).</p>
          <button type="button" className="vn-botao principal" data-focusable="true" onClick={() => navigate('/ajustes')}>Abrir Ajustes →</button>
        </VazioNovo>
      )}

      {andamento.length > 0 && (
        <FileiraNova titulo="Continue assistindo">
          {andamento.map((a) => (
            <PosterNovo
              key={a.origem.titulo}
              titulo={a.origem.titulo}
              capa={a.origem.capa}
              etiqueta={etiqueta(a.origem.tipo)}
              linha={a.rotulo}
              progresso={a.fracao}
              aoAbrir={() => abrirVod(a.origem)}
              aoFocar={() => passarSob(a.origem)}
            />
          ))}
        </FileiraNova>
      )}

      {noAr.length > 0 && (
        <FileiraNova titulo="Na TV agora" aoVerTodos={() => navigate('/tv')} rotuloVerTodos="Abrir TV ao vivo">
          {noAr.map(({ canal, titulo, progresso }) => (
            <CartaoCanalNovo
              key={canal.id}
              nome={canal.name}
              logo={canal.logo}
              linha={titulo}
              aoVivo
              progresso={progresso}
              aoAbrir={() => abrirCanal(canal)}
            />
          ))}
        </FileiraNova>
      )}

      {favCanais.length > 0 && (
        <FileiraNova titulo="Canais favoritos" aoVerTodos={() => navigate('/favoritos')}>
          {favCanais.map((c) => (
            <CartaoCanalNovo
              key={c.id}
              nome={c.name}
              logo={c.logo}
              linha={getCurrentProgram(c.id)?.current?.title ?? c.category}
              aoAbrir={() => abrirCanal(c)}
            />
          ))}
        </FileiraNova>
      )}

      {vodFav.length > 0 && (
        <FileiraNova titulo="Filmes e séries favoritos" aoVerTodos={() => navigate('/favoritos')}>
          {vodFav.slice(0, 20).map((i) => (
            <PosterNovo
              key={chave(i)}
              titulo={i.titulo}
              capa={i.capa}
              etiqueta={etiqueta(i.tipo)}
              linha="♥ Favorito"
              aoAbrir={() => abrirVod(i)}
              aoFocar={() => passarSob(i)}
            />
          ))}
        </FileiraNova>
      )}

      {filas.map((fila) => (
        <FileiraNova key={fila.titulo} titulo={fila.titulo} aoVerTodos={() => navigate('/movies')} rotuloVerTodos="Ver catálogo">
          {fila.itens.map((i) => (
            <PosterNovo
              key={chave(i)}
              titulo={i.titulo}
              capa={i.capa}
              etiqueta={etiqueta(i.tipo)}
              linha={i.ano || ROTULO_TIPO[i.tipo]}
              aoAbrir={() => abrirVod(i)}
              aoFocar={() => passarSob(i)}
            />
          ))}
        </FileiraNova>
      ))}

      {nada && links.canais && links.filmes && (
        <VazioNovo>
          <p>Assista a algo ou marque um favorito para aparecer aqui.</p>
          <button type="button" className="vn-botao principal" data-focusable="true" onClick={() => navigate('/filmes')}>Ver filmes →</button>
        </VazioNovo>
      )}
    </div>
  );
}
