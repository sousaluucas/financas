import { html, useState, brl, NOMES_MES } from '../lib.js';
import { calcular } from '../calc.js';
import { Virada } from './virada.js';
import { Atalho } from './atalho.js';
import { CustoPorCategoria } from './custo.js';
import { situacaoVenc } from './orcamento.js';
import { carregar, definirFechado } from '../dados.js';
import { Folha } from '../componentes.js';

export function Inicio({ d, aba, ir }) {
  const [confirmar, setConfirmar] = useState(false);
  if (aba === 'inicio/virar') return html`<${Virada} d=${d} ir=${ir} />`;
  if (aba === 'inicio/atalho') return html`<${Atalho} d=${d} />`;
  const c = calcular(d);
  const hojeDia = new Date().getDate();
  const vencendo = d.orcamento.filter((o) => situacaoVenc(o, d) !== 'ok' && c.valorOrc(o) > 0).sort((a, b) => a.dia_vencimento - b.dia_vencimento);
  const rotVenc = (o) => o.dia_vencimento < hojeDia ? `Atrasada · venceu dia ${o.dia_vencimento}` : o.dia_vencimento === hojeDia ? 'Vence hoje' : o.dia_vencimento === hojeDia + 1 ? 'Vence amanhã' : `Vence dia ${o.dia_vencimento}`;
  const corDisp = c.disponivel < -0.004 ? '#FF8A80' : '#4ADE80';
  const corSem = c.porSemana < -0.004 ? '#FF8A80' : '#4ADE80';
  const pctRenda = c.renda > 0 ? Math.round((c.custoVida / c.renda) * 100) : 0;
  const pctFixo = c.custoVida > 0 ? Math.round((c.custoFixo / c.custoVida) * 100) : 0;
  const pctEss = c.custoVida > 0 ? (c.custoEssencial / c.custoVida) * 100 : 0;

  return html`
    <div class="topo">
      <div><h1>Olá!</h1></div>
      <div style="display:flex;gap:8px"><button class="btn sec" onClick=${() => ir('inicio/atalho')}>Ajustes</button>
      <button class="btn sec" onClick=${() => setConfirmar(true)}>${d.mes.fechado ? 'Reabrir mês' : 'Fechar mês'}</button>
      <button class="btn sec" onClick=${() => ir('inicio/virar')}>Virar mês</button></div>
    </div>
    <div class="grade duas">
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

      ${vencendo.length > 0 && html`<section class="card" style="grid-column:1/-1">
        <div class="linha-titulo"><h2>Vencem nos próximos dias</h2><a href="#orcamento" style="font-size:13px;font-weight:600">Orçamento</a></div>
        <div class="lista">${vencendo.map((o) => { const s = situacaoVenc(o, d); return html`<div class="item">
          <div class="info" style="cursor:default"><span class="desc">${o.descricao}</span>
            <span style=${{ fontSize: '12px', fontWeight: 600, color: s === 'atrasada' ? 'var(--vermelho)' : '#92400E' }}>${rotVenc(o)}</span></div>
          <span class="valor">${brl(c.valorOrc(o))}</span></div>`; })}</div>
      </section>`}
      <${CustoPorCategoria} c=${c} estilo="grid-column:1/-1" />
    </div>
    ${confirmar && html`<${Folha} titulo=${(d.mes.fechado ? 'Reabrir ' : 'Fechar ') + NOMES_MES[d.mes.mes - 1]} onFechar=${() => setConfirmar(false)}>
      ${d.mes.fechado
        ? html`<span style="font-size:14px;line-height:1.45">Ao reabrir, ${NOMES_MES[d.mes.mes - 1]} volta a aceitar mudanças: marcar contas, editar valores, devedores e saldos.</span>`
        : html`<span style="font-size:14px;line-height:1.45">Depois de fechado, ninguém consegue mudar nada de ${NOMES_MES[d.mes.mes - 1]} (contas, cartão fixo, ganhos, devedores e saldos) até ele ser reaberto. Isso vale para você e para a Patrícia.</span>`}
      <button class="btn" onClick=${async () => { await definirFechado(!d.mes.fechado); setConfirmar(false); }}>${d.mes.fechado ? 'Reabrir mês' : 'Fechar mês'}</button>
      <button class="btn claro" onClick=${() => setConfirmar(false)}>Cancelar</button>
    <//>`}`;
}
