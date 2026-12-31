/**
 * Ajustes > Portais Stalker / MAG: endereço do portal e o MAC cadastrado nele.
 * Mesmo visual das Contas Xtream e do FormListas (Listas.css).
 */
import { useEffect, useId, useRef, useState } from 'react';
import {
  adicionarConta, aoMudar, atualizarAgora, listarContas, removerConta, type ContaStalker,
} from '../services/stalker';
import './Listas.css';

interface Props {
  notificar: (texto: string) => void;
}

type Fase = { tipo: 'editando' } | { tipo: 'testando' } | { tipo: 'erro'; motivo: string };

const VAZIO = { nome: '', portal: '', mac: '' };

function quando(ms: number): string {
  if (!ms) return 'ainda não baixado';
  const d = new Date(ms);
  const dois = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} às ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export function ContasStalker({ notificar }: Props) {
  const [contas, setContas] = useState<ContaStalker[]>(listarContas);
  const [valores, setValores] = useState(VAZIO);
  const [fase, setFase] = useState<Fase>({ tipo: 'editando' });
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [agora] = useState(() => Date.now());
  const id = useId();
  const rodada = useRef(0);

  useEffect(() => aoMudar(() => setContas(listarContas()), true), []);

  const testando = fase.tipo === 'testando';
  const muda = (campo: keyof typeof VAZIO, v: string) => {
    setValores((atual) => ({ ...atual, [campo]: v }));
    if (fase.tipo === 'erro') setFase({ tipo: 'editando' });
  };

  const entrar = async () => {
    const minha = ++rodada.current;
    setFase({ tipo: 'testando' });
    const resultado = await adicionarConta(valores);
    if (minha !== rodada.current) return;
    if (typeof resultado === 'string') { setFase({ tipo: 'erro', motivo: resultado }); return; }
    setValores(VAZIO);
    setFase({ tipo: 'editando' });
    notificar(`Portal "${resultado.nome}" conectado. Baixando os canais…`);
    setOcupada(resultado.id);
    try {
      const total = await atualizarAgora(resultado.id);
      notificar(`${total} canais de "${resultado.nome}" adicionados`);
    } catch {
      notificar('Portal salvo, mas ele não entregou os canais agora. Tente "Atualizar".');
    } finally {
      setOcupada(null);
    }
  };

  const atualizar = async (conta: ContaStalker) => {
    setOcupada(conta.id);
    try {
      const total = await atualizarAgora(conta.id);
      notificar(`${total} canais de "${conta.nome}" atualizados`);
    } catch {
      notificar(`O portal "${conta.nome}" não respondeu. Os canais de antes continuam valendo.`);
    } finally {
      setOcupada(null);
    }
  };

  const remover = async (conta: ContaStalker) => {
    setOcupada(conta.id);
    await removerConta(conta.id);
    setOcupada(null);
    notificar(`Portal "${conta.nome}" removido`);
  };

  const campos: { campo: keyof typeof VAZIO; rotulo: string; placeholder: string; ajuda?: string }[] = [
    { campo: 'portal', rotulo: 'Portal', placeholder: 'http://servidor.exemplo.com:8080/c/', ajuda: 'O endereço que o fornecedor passou para o aparelho MAG (normalmente termina em /c/).' },
    { campo: 'mac', rotulo: 'MAC address', placeholder: '00:1A:79:XX:XX:XX', ajuda: 'O MAC cadastrado no portal. Pode digitar com ou sem os dois-pontos.' },
    { campo: 'nome', rotulo: 'Nome (opcional)', placeholder: 'Como o portal aparece aqui' },
  ];

  return (
    <div className="listas-form">
      {contas.map((conta) => {
        const vencida = !!conta.expira && conta.expira < agora;
        return (
          <div className="listas-campo listas-conta" key={conta.id}>
            <div className="listas-rotulo">
              <label>{conta.nome}</label>
              <span className="listas-acoes">
                <button type="button" className="listas-apagar neutro" onClick={() => void atualizar(conta)} disabled={!!ocupada}>
                  {ocupada === conta.id ? 'Atualizando…' : 'Atualizar'}
                </button>
                <button type="button" className="listas-apagar" onClick={() => void remover(conta)} disabled={!!ocupada}>Remover</button>
              </span>
            </div>
            <small>
              {conta.portal} · {conta.mac}
              <br />
              {conta.totalCanais ? `${conta.totalCanais} canais` : 'sem canais ainda'} · atualizado {quando(conta.atualizadaEm)}
              {conta.expira ? (
                <> · <span className={vencida ? 'listas-conta-vencida' : ''}>
                  {vencida ? 'venceu em' : 'vence em'} {new Date(conta.expira).toLocaleDateString('pt-BR')}
                </span></>
              ) : null}
            </small>
          </div>
        );
      })}

      <form className="listas-form" onSubmit={(e) => { e.preventDefault(); void entrar(); }} noValidate>
        {campos.map((c) => (
          <div className="listas-campo" key={c.campo}>
            <label htmlFor={`${id}-${c.campo}`}>{c.rotulo}</label>
            <input
              id={`${id}-${c.campo}`}
              type="text"
              inputMode={c.campo === 'portal' ? 'url' : undefined}
              autoComplete="off"
              autoCapitalize={c.campo === 'mac' ? 'characters' : 'none'}
              autoCorrect="off"
              spellCheck={false}
              placeholder={c.placeholder}
              value={valores[c.campo]}
              disabled={testando}
              onChange={(e) => muda(c.campo, e.target.value)}
              className={fase.tipo === 'erro' && c.campo !== 'nome' ? 'invalido' : ''}
            />
            {c.ajuda && <small>{c.ajuda}</small>}
          </div>
        ))}

        {fase.tipo === 'erro' && (
          <div className="listas-erro" role="alert">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
            <span>{fase.motivo}</span>
          </div>
        )}

        <div className="listas-botoes">
          <button
            type="submit"
            className="listas-botao principal"
            disabled={testando || !valores.portal.trim() || !valores.mac.trim()}
          >
            {testando ? 'Conectando…' : contas.length ? 'Adicionar outro portal' : 'Conectar'}
          </button>
        </div>
      </form>
    </div>
  );
}
