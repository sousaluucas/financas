// Histórico mês a mês (Análise): renda, Custo de Vida, investimento, cartão e sobra de cada mês guardado.
import { html, useState, useEffect, sb, brl, MES_CURTO, NOMES_MES } from '../lib.js';
import { calcular } from '../calc.js';

const TABELAS = ['saldos', 'ganhos', 'orcamento', 'fixos', 'devedores', 'abastecimentos', 'compras'];

async function carregarTudo(d) {
  const res = await Promise.all(TABELAS.map((t) => sb.from(t).select('*')));
  const erro = res.find((r) => r.error);
  if (erro) throw erro.error;
  const todos = Object.fromEntries(TABELAS.map((t, i) => [t, res[i].data]));
  return [...d.meses].sort((a, b) => a.ano - b.ano || a.mes - b.mes).map((m) => {
    const fixos = todos.fixos.filter((f) => f.mes_id === m.id);
    const ids = new Set(fixos.map((f) => f.id));
    const dm = { ...d, mes: m, fixos, abastecimentos: todos.abastecimentos.filter((a) => ids.has(a.fixo_id)),
      saldos: todos.saldos.filter((x) => x.mes_id === m.id), ganhos: todos.ganhos.filter((x) => x.mes_id === m.id),
      orcamento: todos.orcamento.filter((x) => x.mes_id === m.id), devedores: todos.devedores.filter((x) => x.mes_id === m.id),
      compras: todos.compras.filter((x) => x.mes_id === m.id) };
    const c = calcular(dm);
    const investimento = dm.orcamento.filter((o) => o.tipo === 'Investimento').reduce((s, o) => s + Number(o.valor), 0);
    const cartao = dm.orcamento.filter((o) => o.auto).reduce((s, o) => s + c.valorOrc(o), 0);
    return { m, renda: c.renda, custo: c.custoVida, investimento, cartao, sobra: c.renda - c.custoVida - investimento, fechado: !!m.fechado };
  });
}

const METRICAS = [['custo', 'Custo de Vida'], ['investimento', 'Investimento'], ['cartao', 'Cartão'], ['sobra', 'Sobra'], ['renda', 'Renda']];

export function Historico({ d }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [metrica, setMetrica] = useState('custo');
  const [sel, setSel] = useState(null);
  useEffect(() => { carregarTudo(d).then(setDados).catch((e) => setErro(e.message || String(e))); }, [d.meses.length, d.mes.id]);

  if (erro) return html`<section class="card"><h2>Histórico mês a mês</h2><span class="muted">Não consegui carregar: ${erro}</span></section>`;
  if (!dados) return html`<section class="card"><h2>Histórico mês a mês</h2><span class="muted">Carregando…</span></section>`;

  const k = sel === null ? dados.length - 1 : Math.min(sel, dados.length - 1);
  const atual = dados[k], ant = k > 0 ? dados[k - 1] : null;
  const max = Math.max(1, ...dados.map((x) => Math.abs(x[metrica])));
  const nome = (m) => NOMES_MES[m.mes - 1] + ' de ' + m.ano;
  const delta = (campo) => {
    if (!ant) return '';
    const v = atual[campo] - ant[campo];
    if (Math.abs(v) < 0.005) return 'igual';
    return (v > 0 ? '+' : '−') + brl(Math.abs(v)).replace('−', '');
  };
  // para custo e cartão, subir é ruim; para sobra, renda e investimento, subir é bom
  const corDelta = (campo) => {
    if (!ant) return 'var(--suave)';
    const v = atual[campo] - ant[campo];
    if (Math.abs(v) < 0.005) return 'var(--suave)';
    const bom = ['custo', 'cartao'].includes(campo) ? v < 0 : v > 0;
    return bom ? 'var(--verde)' : 'var(--vermelho)';
  };

  return html`<section class="card">
    <div class="linha-titulo"><h2>Histórico mês a mês</h2><span class="muted">${dados.length} ${dados.length === 1 ? 'mês' : 'meses'}</span></div>
    ${dados.length < 3 && html`<span class="muted">Fica mais útil a partir do terceiro mês guardado. Toque numa barra para ver o mês.</span>`}
    <div class="chips">${METRICAS.map(([id, t]) => html`<button class=${'chip' + (metrica === id ? ' on' : '')} style="padding:6px 10px;font-size:12px" onClick=${() => setMetrica(id)}>${t}</button>`)}</div>
    <div style="display:flex;align-items:flex-end;gap:6px;height:140px;border-bottom:1px solid #D9DDE3">
      ${dados.map((x, i) => html`<button onClick=${() => setSel(i)} title=${nome(x.m) + ': ' + brl(x[metrica])} aria-label=${nome(x.m) + ': ' + brl(x[metrica])}
        style="flex:1;max-width:72px;height:100%;display:flex;align-items:flex-end;background:none;border:none;padding:0;cursor:pointer">
        <span style=${{ display: 'block', width: '100%', height: Math.max(2, (Math.abs(x[metrica]) / max) * 100) + '%', borderRadius: '4px 4px 0 0',
          background: x[metrica] < 0 ? (i === k ? '#B42318' : '#FECACA') : (i === k ? '#4F46E5' : '#C7D2FE') }}></span></button>`)}
    </div>
    <div style="display:flex;gap:6px">${dados.map((x) => html`<span style="flex:1;max-width:72px;text-align:center;font-size:10px;color:var(--suave)">${MES_CURTO[x.m.mes - 1]}/${String(x.m.ano).slice(2)}</span>`)}</div>
    <b style="font-size:13px">${nome(atual.m)}${atual.fechado ? ' · fechado' : ''}${ant ? html` <span class="muted" style="font-weight:400">· comparado com ${NOMES_MES[ant.m.mes - 1]}</span>` : ''}</b>
    <div class="lista">${METRICAS.map(([id, t]) => html`<div class="item" style="padding:8px 0">
      <div class="info" style="cursor:default"><span style="font-size:14px">${t}</span></div>
      <span class="valor" style=${{ color: id === 'sobra' && atual.sobra < 0 ? 'var(--vermelho)' : undefined }}>${brl(atual[id])}</span>
      <span style=${{ fontSize: '12px', fontWeight: 600, minWidth: '92px', textAlign: 'right', color: corDelta(id) }}>${delta(id)}</span>
    </div>`)}</div>
    <span class="muted">Sobra = renda − Custo de Vida − investimento. Cartão = soma das faturas e do Cartão fixo a lançar no Orçamento.</span>
  </section>`;
}
