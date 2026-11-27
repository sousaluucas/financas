import { html, useState, brl, NOMES_MES } from '../lib.js';
import { calcular } from '../calc.js';
import { Virada } from './virada.js';
import { Atalho } from './atalho.js';
import { carregar } from '../dados.js';

export function Inicio({ d, aba, ir }) {
  const [aberta, setAberta] = useState(null);
  if (aba === 'inicio/virar') return html`<${Virada} d=${d} ir=${ir} />`;
  if (aba === 'inicio/atalho') return html`<${Atalho} d=${d} />`;
  const c = calcular(d);
  const corDisp = c.disponivel < -0.004 ? '#FF8A80' : '#4ADE80';
  const corSem = c.porSemana < -0.004 ? '#FF8A80' : '#4ADE80';
  const pctRenda = c.renda > 0 ? Math.round((c.custoVida / c.renda) * 100) : 0;
  const pctFixo = c.custoVida > 0 ? Math.round((c.custoFixo / c.custoVida) * 100) : 0;
  const pctEss = c.custoVida > 0 ? (c.custoEssencial / c.custoVida) * 100 : 0;
  const max = c.porCategoria.length ? c.porCategoria[0].total : 1;

  return html`
    <div class="topo">
      <div><select class="sub" aria-label="Mês" value=${d.mes.id} onChange=${(e) => carregar(e.target.value)}
          style="border:none;background:none;padding:0;font-size:13px;color:var(--suave);cursor:pointer">
          ${d.meses.map((m) => html`<option value=${m.id}>${NOMES_MES[m.mes - 1]} de ${m.ano}</option>`)}</select><h1>Olá!</h1></div>
      <div style="display:flex;gap:8px"><button class="btn sec" onClick=${() => ir('inicio/atalho')} aria-label="Atalho do iPhone">Atalho</button>
      <button class="btn sec" onClick=${() => ir('inicio/virar')}>Virar mês</button></div>
    </div>
    <div class="grade">
      <section class="hero" aria-label="Disponível para gastar no mês">
        <span class="rot">Disponível para gastar no mês</span>
        <span class="grande" style=${{ color: corDisp }}>${brl(c.disponivel)}</span>
        <div class="mini">
          <div><span>Investimento</span><b>${brl(c.investimento)}</b></div>
          <div><span>Por semana · ${c.semanas} ${c.semanas === 1 ? 'semana' : 'semanas'}</span><b style=${{ color: corSem }}>${brl(c.porSemana)}</b></div>
        </div>
      </section>

      <section class="card">
        <h2>Custo de Vida</h2>
        <div class="mini">
          <div><span>Renda</span><b>${brl(c.renda)}</b></div>
          <div><span>Custo de Vida</span><b>${brl(c.custoVida)}</b></div>
          <div><span>Do cartão fixo</span><b>${brl(c.custoFixo)}</b></div>
        </div>
        <span class="muted">Custo de Vida = ${pctRenda}% da renda · cartão fixo = ${pctFixo}% do custo</span>
        <div style="display:flex;height:8px;border-radius:4px;overflow:hidden;background:#E4E7EC">
          <div style=${{ width: pctEss + '%', background: '#10B981' }}></div><div style=${{ width: 100 - pctEss + '%', background: '#E8A13A' }}></div>
        </div>
        <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:13px">
          <span><span style="color:#059669">●</span> Essencial ${brl(c.custoEssencial)}</span>
          <span><span style="color:#B57716">●</span> Não essencial ${brl(c.custoNaoEssencial)}</span>
        </div>
      </section>

      <section class="card" style="grid-column:1/-1">
        <div class="linha-titulo"><h2>Custo de Vida por categoria</h2><span class="muted">toque para ver os lançamentos</span></div>
        <div class="lista">
          ${c.porCategoria.map((g) => html`<div style="border-bottom:1px solid var(--linha)">
            <button onClick=${() => setAberta(aberta === g.id ? null : g.id)} aria-expanded=${aberta === g.id}
              style="width:100%;display:flex;align-items:center;gap:10px;background:none;border:none;padding:10px 0;cursor:pointer;text-align:left">
              <span style="flex:1;display:flex;flex-direction:column;gap:6px">
                <span style="font-size:14px;font-weight:500">${g.nome} <span class="muted">${g.pct}%</span></span>
                <span class="barra"><div style=${{ width: (g.total / max) * 100 + '%' }}></div></span>
              </span>
              <span class="valor">${brl(g.total)}</span><span class="muted">${aberta === g.id ? '▴' : '▾'}</span>
            </button>
            ${aberta === g.id && html`<div style="display:flex;flex-direction:column;gap:6px;padding:0 0 12px 10px">
              ${g.itens.map((i) => html`<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#3F4652">
                <span>${i.desc} <span class="muted">· ${i.origem}</span></span><span>${brl(i.valor)}</span></div>`)}
            </div>`}
          </div>`)}
        </div>
      </section>
    </div>`;
}
