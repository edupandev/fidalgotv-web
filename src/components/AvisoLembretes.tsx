/**
 * Aviso dos lembretes de programa, em qualquer tela.
 *
 * - 1 minuto antes do início: "Começa em instantes", com Assistir agora / Dispensar.
 * - Na hora: com a troca automática ligada (Ajustes > Lembretes), conta 10 s e
 *   vai para o canal; "Cancelar" segura. Quem já está no canal não é incomodado.
 * - Abriu o app com o programa já começado: avisa, mas só troca sozinho se o
 *   início foi há menos de 2 minutos (não pular de canal do nada ao abrir).
 *
 * Pacote 2 do ynotv ("auto-swaps to a channel when a program goes live"),
 * reescrito para o FidalGO.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { marcar, useLembretes, useTrocaAutomatica, type Lembrete } from '../services/lembretes';
import './AvisoLembretes.css';

const ANTES_MS = 60_000;
const CONTAGEM_S = 10;
const TROCA_TARDIA_MS = 2 * 60_000;

function hora(ms: number): string {
  const d = new Date(ms);
  const dois = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export function AvisoLembretes() {
  const lembretes = useLembretes();
  const trocaLigada = useTrocaAutomatica();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [agora, setAgora] = useState(() => Date.now());
  // Quando o app abriu: programa que já tinha começado conta os 10 s a partir daqui.
  const [abertoEm] = useState(() => Date.now());

  const assistindo = (l: Lembrete) => pathname === `/tv/${l.canalId}`;

  // O primeiro lembrete que pede atenção agora (ainda não resolvido).
  const atual = useMemo(
    () => lembretes.find((l) => !l.trocado && agora >= l.inicio - ANTES_MS && agora < l.fim) ?? null,
    [lembretes, agora],
  );

  const comecou = !!atual && agora >= atual.inicio;
  const podeTrocarSozinho = !!atual && comecou && trocaLigada && !assistindo(atual)
    && agora - atual.inicio < TROCA_TARDIA_MS;
  // Contagem derivada do relógio: sem estado próprio para desencontrar.
  const prazo = atual ? Math.max(atual.inicio, abertoEm) + CONTAGEM_S * 1000 : 0;
  const contagem = podeTrocarSozinho ? Math.max(0, Math.ceil((prazo - agora) / 1000)) : null;

  // Relógio do aviso: 1 s durante a contagem, 5 s no resto do tempo.
  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), contagem !== null ? 1000 : 5000);
    return () => window.clearInterval(id);
  }, [contagem !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  const irPara = (l: Lembrete) => {
    marcar(l.id, { avisado: true, trocado: true });
    navigate(`/tv/${l.canalId}`);
  };

  // Já está no canal: nada a avisar.
  useEffect(() => {
    if (atual && assistindo(atual)) marcar(atual.id, { avisado: true, trocado: true });
  }, [atual, pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fim da contagem: troca de canal.
  useEffect(() => {
    if (atual && contagem === 0) irPara(atual);
  }, [contagem, atual?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!atual || assistindo(atual)) return null;

  const dispensar = () => marcar(atual.id, { avisado: true, trocado: true });

  return (
    <div className="lembrete-aviso" role="alert" aria-live="assertive">
      <span className="lembrete-aviso-chamada">
        {comecou ? 'Começou agora' : `Começa às ${hora(atual.inicio)}`} · {atual.canalNome}
      </span>
      <strong className="lembrete-aviso-titulo">{atual.titulo}</strong>
      {contagem !== null && (
        <span className="lembrete-aviso-contagem">Mudando para o canal em {contagem} s…</span>
      )}
      <div className="lembrete-aviso-botoes">
        <button type="button" className="principal" data-focusable="true" onClick={() => irPara(atual)}>
          Assistir agora
        </button>
        <button type="button" data-focusable="true" onClick={dispensar}>
          {contagem !== null ? 'Cancelar' : 'Dispensar'}
        </button>
      </div>
    </div>
  );
}
