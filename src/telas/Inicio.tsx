/**
 * Início: o mesmo da TV Box e do Mac — o título sob o ponteiro em destaque no
 * alto, e fileiras embaixo: Continue assistindo, Ao vivo agora (cartões largos
 * com o programa no ar), Favoritos e os destaques do catálogo.
 *
 * Os dados vêm de `useDadosInicio()`; com Ajustes > Visual > Novo ligado, o
 * desenho é o do visual novo (src/visual/novo/InicioNovo.tsx).
 */
import { useNavigate } from 'react-router-dom';
import { Abertura } from '../components/AberturaFidalGo';
import { BarraTopo } from '../components/BarraTopo';
import { CartaoCapa, CartaoLargo, Fileira, Heroi, SemLista } from '../components/Telas';
import { getCurrentProgram } from '../services/epgService';
import { ROTULO_TIPO, useAbrirVod } from './compartilhado';
import { useDadosInicio } from './inicioDados';
import { useVisualNovo } from '../visual/preferencia';
import { InicioNovo } from '../visual/novo/InicioNovo';
import type { Channel } from '../types/channel';

export function Inicio() {
  const navigate = useNavigate();
  const abrirVod = useAbrirVod();
  const dados = useDadosInicio();
  const novo = useVisualNovo();
  const { links, andamento, noAr, favCanais, vodFav, filas, heroi, passarSob } = dados;

  if (novo) return <InicioNovo dados={dados} />;

  const abrirCanal = (c: Channel) => navigate(`/tv/${c.id}`);

  return (
    <div className="tela tela-com-barra">
      <Abertura />
      <BarraTopo />
      <Heroi item={heroi} />

      {!links.canais && <SemLista tipo="canais" />}
      {!links.filmes && <SemLista tipo="filmes" />}

      {andamento.length > 0 && (
        <Fileira titulo="Continue assistindo">
          {andamento.map((a) => (
            <CartaoCapa
              key={a.origem.titulo}
              titulo={a.origem.titulo}
              capa={a.origem.capa}
              rotulo={a.rotulo}
              progresso={a.fracao}
              aoAbrir={() => abrirVod(a.origem)}
              aoPassar={() => passarSob(a.origem)}
            />
          ))}
        </Fileira>
      )}

      {noAr.length > 0 && (
        <Fileira titulo="Ao vivo agora" aoVerTodos={() => navigate('/tv')} rotuloVerTodos="Abrir Ao vivo">
          {noAr.map(({ canal, titulo, progresso }) => (
            <CartaoLargo
              key={canal.id}
              titulo={canal.name}
              linha={titulo}
              logo={canal.logo}
              selo="AO VIVO"
              progresso={progresso}
              aoAbrir={() => abrirCanal(canal)}
            />
          ))}
        </Fileira>
      )}

      {favCanais.length > 0 && (
        <Fileira titulo="Canais favoritos" aoVerTodos={() => navigate('/favoritos')}>
          {favCanais.map((c) => (
            <CartaoLargo key={c.id} titulo={c.name} logo={c.logo}
              linha={getCurrentProgram(c.id)?.current?.title ?? c.category}
              aoAbrir={() => abrirCanal(c)} />
          ))}
        </Fileira>
      )}

      {vodFav.length > 0 && (
        <Fileira titulo="Filmes e séries favoritos" aoVerTodos={() => navigate('/favoritos')}>
          {vodFav.slice(0, 20).map((i) => (
            <CartaoCapa key={`${i.tipo}${i.titulo}${i.ano}`} titulo={i.titulo} capa={i.capa}
              rotulo={ROTULO_TIPO[i.tipo]} aoAbrir={() => abrirVod(i)} aoPassar={() => passarSob(i)} />
          ))}
        </Fileira>
      )}

      {filas.map((fila) => (
        <Fileira key={fila.titulo} titulo={fila.titulo} aoVerTodos={() => navigate('/movies')} rotuloVerTodos="Abrir On Demand">
          {fila.itens.map((i) => (
            <CartaoCapa key={`${i.tipo}${i.titulo}${i.ano}`} titulo={i.titulo} capa={i.capa}
              rotulo={i.ano || ROTULO_TIPO[i.tipo]} aoAbrir={() => abrirVod(i)} aoPassar={() => passarSob(i)} />
          ))}
        </Fileira>
      ))}
    </div>
  );
}
