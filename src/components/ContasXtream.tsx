/**
 * Ajustes > Contas Xtream Codes: entrar num painel IPTV com servidor, usuário
 * e senha (ou colando o link M3U do painel) e trazer os canais ao vivo dele.
 *
 * Mesmo visual do FormListas (Listas.css): os mesmos campos, botões e aviso
 * de erro. Os canais aparecem nas telas junto com os da lista principal.
 */
import { useEffect, useId, useRef, useState } from 'react';
import {
  adicionarConta, aoMudar, atualizarAgora, interpretarLinkM3u, listarContas, removerConta,
  type ContaXtream,
} from '../services/xtream';
import './Listas.css';

interface Props {
  /** Mensagem curta no aviso da tela de Ajustes. */
  notificar: (texto: string) => void;
}

type Fase = { tipo: 'editando' } | { tipo: 'testando' } | { tipo: 'erro'; motivo: string };

const VAZIO = { nome: '', servidor: '', usuario: '', senha: '' };

function quando(ms: number): string {
  if (!ms) return 'ainda não baixado';
  const d = new Date(ms);
  const dois = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} às ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

function vencimento(conta: ContaXtream, agora: number): string | null {
  if (!conta.expira) return null;
  const dias = Math.ceil((conta.expira - agora) / 86_400_000);
  const data = new Date(conta.expira).toLocaleDateString('pt-BR');
  if (dias < 0) return `venceu em ${data}`;
  if (dias === 0) return 'vence hoje';
  return `vence em ${data} (${dias} dia${dias === 1 ? '' : 's'})`;
}

export function ContasXtream({ notificar }: Props) {
  const [contas, setContas] = useState<ContaXtream[]>(listarContas);
  const [valores, setValores] = useState(VAZIO);
  const [fase, setFase] = useState<Fase>({ tipo: 'editando' });
  const [ocupada, setOcupada] = useState<string | null>(null);
  // Hora lida uma vez ao abrir a tela: vencimento em dias não muda em minutos.
  const [agora] = useState(() => Date.now());
  const id = useId();
  // A resposta de um teste antigo não pode vencer um clique mais novo.
  const rodada = useRef(0);

  useEffect(() => aoMudar(() => setContas(listarContas()), true), []);

  const testando = fase.tipo === 'testando';

  const muda = (campo: keyof typeof VAZIO, v: string) => {
    // Colou o link M3U do painel no campo do servidor: preenche os três de uma vez.
    if (campo === 'servidor') {
      const doLink = interpretarLinkM3u(v);
      if (doLink) {
        setValores((atual) => ({ ...atual, servidor: doLink.servidor, usuario: doLink.usuario, senha: doLink.senha }));
        if (fase.tipo === 'erro') setFase({ tipo: 'editando' });
        return;
      }
    }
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
    notificar(`Conta "${resultado.nome}" conectada. Baixando os canais…`);
    setOcupada(resultado.id);
    try {
      const total = await atualizarAgora(resultado.id);
      notificar(`${total} canais de "${resultado.nome}" adicionados`);
    } catch {
      notificar(`Conta salva, mas o painel não entregou os canais agora. Tente "Atualizar".`);
    } finally {
      setOcupada(null);
    }
  };

  const atualizar = async (conta: ContaXtream) => {
    setOcupada(conta.id);
    try {
      const total = await atualizarAgora(conta.id);
      notificar(`${total} canais de "${conta.nome}" atualizados`);
    } catch {
      notificar(`O painel "${conta.nome}" não respondeu. Os canais de antes continuam valendo.`);
    } finally {
      setOcupada(null);
    }
  };

  const remover = async (conta: ContaXtream) => {
    setOcupada(conta.id);
    await removerConta(conta.id);
    setOcupada(null);
    notificar(`Conta "${conta.nome}" removida`);
  };

  const campos: { campo: keyof typeof VAZIO; rotulo: string; ajuda?: string; tipo?: string; placeholder: string }[] = [
    { campo: 'servidor', rotulo: 'Servidor', placeholder: 'http://painel.exemplo.com:8080', ajuda: 'Endereço com a porta. Também dá para colar aqui o link M3U do painel (get.php?username=…), que os campos se preenchem sozinhos.' },
    { campo: 'usuario', rotulo: 'Usuário', placeholder: 'usuário' },
    { campo: 'senha', rotulo: 'Senha', placeholder: 'senha', tipo: 'password' },
    { campo: 'nome', rotulo: 'Nome (opcional)', placeholder: 'Como a conta aparece aqui' },
  ];

  return (
    <div className="listas-form">
      {contas.map((conta) => {
        const venc = vencimento(conta, agora);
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
              {conta.servidor} · {conta.usuario}
              <br />
              {conta.totalCanais ? `${conta.totalCanais} canais` : 'sem canais ainda'} · atualizado {quando(conta.atualizadaEm)}
              {conta.maxConexoes ? ` · até ${conta.maxConexoes} tela${conta.maxConexoes === 1 ? '' : 's'} ao mesmo tempo` : ''}
              {venc ? <> · <span className={vencida ? 'listas-conta-vencida' : ''}>{venc}</span></> : null}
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
              type={c.tipo || 'text'}
              inputMode={c.campo === 'servidor' ? 'url' : undefined}
              autoComplete="off"
              autoCapitalize="none"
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
            disabled={testando || !valores.servidor.trim() || !valores.usuario.trim() || !valores.senha.trim()}
          >
            {testando ? 'Conectando…' : contas.length ? 'Adicionar outra conta' : 'Conectar'}
          </button>
        </div>
      </form>
    </div>
  );
}
