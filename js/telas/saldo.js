// Pergunta "Atualizar o saldo?" depois de marcar uma conta como paga ou um recebimento.
import { html, useState, brl, num } from '../lib.js';
import { atualizar } from '../dados.js';
import { Folha } from '../componentes.js';

// pergunta = { titulo, descricao, valor, sinal: -1 (saiu dinheiro) | +1 (entrou dinheiro) }
export function PerguntaSaldo({ d, pergunta, onFechar }) {
  const [txt, setTxt] = useState(String(Number(pergunta.valor).toFixed(2)).replace('.', ','));
  const v = num(txt) * pergunta.sinal;
  const saldos = [...d.saldos].sort((a, b) => a.ordem - b.ordem);
  const aplicar = async (s) => { await atualizar('saldos', s.id, { valor: Math.round((Number(s.valor) + v) * 100) / 100 }); onFechar(); };

  return html`<${Folha} titulo=${pergunta.titulo} onFechar=${onFechar}>
    <span style="font-size:14px;line-height:1.45">${pergunta.descricao}</span>
    <label class="rotulo">${pergunta.sinal < 0 ? 'Valor que saiu da conta' : 'Valor que entrou na conta'}
      <input class="entrada" inputmode="decimal" value=${txt} onInput=${(e) => setTxt(e.target.value)} /></label>
    <span class="muted">Escolha a conta para atualizar:</span>
    ${saldos.map((s) => html`<button class="btn sec" style="display:flex;flex-direction:column;align-items:stretch;gap:4px;text-align:left;padding:12px 14px" onClick=${() => aplicar(s)}>
      <span style="font-size:15px;font-weight:700">${s.nome}</span>
      <span style="font-size:13px;font-weight:500;color:var(--suave)">${brl(s.valor)} → <b style=${{ color: v < 0 ? 'var(--vermelho)' : 'var(--verde)' }}>${brl(Number(s.valor) + v)}</b></span>
    </button>`)}
    <button class="btn claro" onClick=${onFechar}>Agora não</button>
  <//>`;
}
