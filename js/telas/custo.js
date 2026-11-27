// Quadro "Custo de Vida por categoria" — o mesmo no Início e na Análise.
import { html, useState, brl, Tag } from '../lib.js';
import { agrupar } from '../calc.js';

export function CustoPorCategoria({ c, titulo = 'Custo de Vida por categoria', estilo }) {
  const [fonte, setFonte] = useState('Tudo');
  const [aberta, setAberta] = useState(null);
  const [tipo, setTipo] = useState('Todos');
  const daFonte = c.itensCusto.filter((i) => fonte === 'Tudo' || i.origem === fonte);
  const ess = daFonte.filter((i) => i.essencial).reduce((s, i) => s + i.valor, 0);
  const nao = daFonte.reduce((s, i) => s + i.valor, 0) - ess;
  const pEss = ess + nao > 0 ? (ess / (ess + nao)) * 100 : 0;
  const itens = daFonte.filter((i) => tipo === 'Todos' || (tipo === 'Essencial' ? i.essencial : !i.essencial));
  const total = itens.reduce((s, i) => s + i.valor, 0);
  const grupos = agrupar(itens, c.catPorId, total);
  const max = grupos.length ? grupos[0].total : 1;

  return html`<section class="card" style=${estilo}>
    <div class="linha-titulo"><h2>${titulo}</h2><b style="font-size:15px">${brl(total)}</b></div>
    <div class="chips">${['Tudo', 'Orçamento', 'Cartão fixo'].map((t) =>
      html`<button class=${'chip' + (fonte === t ? ' on' : '')} onClick=${() => { setFonte(t); setAberta(null); }}>${t}</button>`)}</div>
    <div style="display:flex;flex-direction:column;gap:8px;background:var(--bg);border-radius:12px;padding:12px">
      <div style="display:flex;height:10px;border-radius:5px;overflow:hidden;background:#E4E7EC">
        <div style=${{ width: pEss + '%', background: '#10B981' }}></div><div style=${{ width: 100 - pEss + '%', background: '#E8A13A' }}></div></div>
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px">
        <span><span style="color:#059669">●</span> Essencial <b>${brl(ess)}</b> <span class="muted">${Math.round(pEss)}%</span></span>
        <span><span style="color:#B57716">●</span> Não essencial <b>${brl(nao)}</b> <span class="muted">${100 - Math.round(pEss)}%</span></span>
      </div>
      <div class="chips">${['Todos', 'Essencial', 'Não essencial'].map((t) =>
        html`<button class=${'chip' + (tipo === t ? ' on' : '')} style="padding:6px 10px;font-size:12px" onClick=${() => { setTipo(t); setAberta(null); }}>${t}</button>`)}</div>
    </div>
    <span class="muted">Só o que é seu: parcelados de terceiros ficam de fora e compras divididas entram só com a sua parte. Toque numa categoria para ver os lançamentos.</span>
    <div class="lista">${grupos.map((g) => html`<div style="border-bottom:1px solid var(--linha)">
      <button onClick=${() => setAberta(aberta === g.id ? null : g.id)} aria-expanded=${aberta === g.id} title=${g.nome + ': ' + brl(g.total)}
        style="width:100%;display:flex;flex-direction:column;gap:6px;background:none;border:none;padding:10px 0;cursor:pointer;text-align:left">
        <span style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <span style="display:flex;align-items:center;gap:6px"><${Tag} t=${g.nome} bg=${g.bg} fg=${g.fg} /><span class="muted">${g.pct}%</span></span>
          <span class="valor">${brl(g.total)} <span class="muted">${aberta === g.id ? '▴' : '▾'}</span></span></span>
        <span class="barra" style="height:10px"><div style=${{ width: (g.total / max) * 100 + '%' }}></div></span>
      </button>
      ${aberta === g.id && html`<div style="display:flex;flex-direction:column;gap:6px;padding:0 0 12px 10px">${g.itens.map((i) =>
        html`<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#3F4652"><span>${i.desc} <span class="muted">· ${i.origem} · ${i.essencial ? 'essencial' : 'não essencial'}</span></span><span>${brl(i.valor)}</span></div>`)}</div>`}
    </div>`)}</div>
  </section>`;
}
