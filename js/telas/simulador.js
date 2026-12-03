// Simulador de compra parcelada: quanto sobra no começo do mês, em 3 cenários de investimento.
import { html, useState, brl, num, NOMES_MES } from '../lib.js';
import { inserir } from '../dados.js';
import { Escolha, Folha } from '../componentes.js';

const CENARIOS = [5000, 2500, 1000];

// O que já está comprometido no mês k (1 = mês seguinte), a partir do mês aberto
export function comprometidoNoMes(d, k) {
  const renda = d.ganhos.reduce((s, g) => s + Number(g.valor), 0);
  const reembolsos = d.devedores.filter((x) => x.recorrencia === 'mensal' || (x.recorrencia === 'parcelado' && x.parcelas_total && (x.parcela_atual || 1) + k <= x.parcelas_total))
    .reduce((s, x) => s + Number(x.valor), 0);
  const contas = d.orcamento.filter((o) => o.repete && !o.auto && o.tipo !== 'Investimento').reduce((s, o) => s + Number(o.valor), 0);
  const cartaoFixo = d.fixos.filter((f) => !f.parcelas_total || (f.parcela_atual || 1) + k <= f.parcelas_total).reduce((s, f) => s + Number(f.valor), 0);
  return { renda, reembolsos, contas, cartaoFixo, entradas: renda + reembolsos, comprometido: contas + cartaoFixo };
}

export function Simulador({ d }) {
  const [desc, setDesc] = useState('');
  const [totalTxt, setTotalTxt] = useState('');
  const [vezes, setVezes] = useState('10');
  const [k, setK] = useState(1);
  const [lancar, setLancar] = useState(false);

  const total = num(totalTxt), n = Math.max(1, parseInt(vezes, 10) || 1);
  const parcela = total > 0 ? Math.round((total / n) * 100) / 100 : 0;
  const base = comprometidoNoMes(d, k);
  const rotMes = (i) => { const m = (d.mes.mes - 1 + i) % 12; const a = d.mes.ano + Math.floor((d.mes.mes - 1 + i) / 12); return NOMES_MES[m] + ' de ' + a; };
  const pct = (v) => (base.entradas > 0 ? Math.round((v / base.entradas) * 100) : 0);
  const cor = (v) => (v < -0.004 ? 'var(--vermelho)' : 'var(--verde)');
  const linhas = CENARIOS.map((inv) => {
    const antes = base.entradas - base.comprometido - inv;
    const depois = antes - parcela;
    return { inv, antes, depois, pAntes: pct(base.comprometido + inv), pDepois: pct(base.comprometido + inv + parcela) };
  });

  return html`
    <div class="topo"><div><a href="#analise" class="sub" style="font-weight:600;color:var(--acento)">← Análise</a><h1>Simular compra</h1></div></div>
    <div class="grade duas">
      <section class="card">
        <h2>O que você quer comprar</h2>
        <label class="rotulo">O que é<input class="entrada" placeholder="Ex.: iPad" value=${desc} onInput=${(e) => setDesc(e.target.value)} /></label>
        <div class="dois">
          <label class="rotulo">Valor total<input class="entrada" inputmode="decimal" placeholder="R$ 0,00" value=${totalTxt} onInput=${(e) => setTotalTxt(e.target.value)} /></label>
          <label class="rotulo">Em quantas vezes<input class="entrada" inputmode="numeric" value=${vezes} onInput=${(e) => setVezes(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        ${parcela > 0 && html`<div class="mini"><div style="background:var(--acento-claro)"><span style="color:var(--acento-escuro)">Parcela</span><b style="color:var(--acento-escuro)">${brl(parcela)} × ${n}</b></div></div>`}
        <label class="rotulo">Mês que você quer olhar
          <select class="entrada" value=${k} onChange=${(e) => setK(Number(e.target.value))}>
            ${Array.from({ length: 12 }, (_, i) => i + 1).map((i) => html`<option value=${i}>${rotMes(i)}${i === 1 ? ' (mês seguinte)' : ''}</option>`)}
          </select></label>
      </section>

      <section class="card">
        <div class="linha-titulo"><h2>Já comprometido em ${rotMes(k)}</h2></div>
        <div class="lista">
          <div class="item" style="padding:8px 0"><div class="info" style="cursor:default"><span>Salários</span></div><span class="valor">${brl(base.renda)}</span></div>
          <div class="item" style="padding:8px 0"><div class="info" style="cursor:default"><span>Devedores que te pagam todo mês</span><span class="muted">mensais e parcelados ainda ativos</span></div><span class="valor">+ ${brl(base.reembolsos)}</span></div>
          <div class="item" style="padding:8px 0"><div class="info" style="cursor:default"><span>Contas fixas do Orçamento</span><span class="muted">as que se repetem, sem investimento e sem faturas</span></div><span class="valor">− ${brl(base.contas)}</span></div>
          <div class="item" style="padding:8px 0"><div class="info" style="cursor:default"><span>Cartão fixo</span><span class="muted">assinaturas, recorrentes e parcelas que ainda estarão ativas</span></div><span class="valor">− ${brl(base.cartaoFixo)}</span></div>
          <div class="item" style="padding:8px 0"><div class="info" style="cursor:default"><b>Sobra antes de investir</b></div><b class="valor" style=${{ color: cor(base.entradas - base.comprometido) }}>${brl(base.entradas - base.comprometido)}</b></div>
        </div>
        <span class="muted">Gastos variáveis do cartão (mercado, delivery etc.) não entram: a sobra é o que fica livre para eles.</span>
      </section>

      <section class="card" style="grid-column:1/-1">
        <h2>Quanto sobra em ${rotMes(k)}${desc.trim() ? ' com ' + desc.trim() : ''}</h2>
        ${parcela === 0 && html`<span class="muted">Digite o valor da compra para ver o efeito.</span>`}
        <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px;min-width:420px">
          <thead><tr style="text-align:left;color:var(--suave);font-size:12px">
            <th style="padding:8px 6px">Investindo</th><th style="padding:8px 6px;text-align:right">Sobra sem a compra</th><th style="padding:8px 6px;text-align:right">Sobra com a compra</th><th style="padding:8px 6px;text-align:right">Renda comprometida</th>
          </tr></thead>
          <tbody>${linhas.map((l) => html`<tr style="border-top:1px solid var(--linha)">
            <td style="padding:10px 6px;font-weight:600">${brl(l.inv)}</td>
            <td style="padding:10px 6px;text-align:right;font-weight:600;color:${cor(l.antes)}">${brl(l.antes)}</td>
            <td style="padding:10px 6px;text-align:right;font-weight:700;color:${cor(l.depois)}">${brl(l.depois)}</td>
            <td style="padding:10px 6px;text-align:right">${l.pAntes}% → <b>${l.pDepois}%</b></td>
          </tr>`)}</tbody>
        </table></div>
        ${parcela > 0 && linhas.some((l) => l.depois < 0) && html`<div class="alerta ruim">Em algum cenário a sobra fica negativa: a compra só cabe reduzindo o investimento ou cortando outros gastos.</div>`}
        ${parcela > 0 && html`<button class="btn" onClick=${() => setLancar(true)}>Comprei: lançar no Cartão fixo</button>`}
      </section>
    </div>
    ${lancar && html`<${Lancar} d=${d} desc=${desc.trim() || 'Compra parcelada'} parcela=${parcela} n=${n} onFechar=${() => setLancar(false)} />`}`;
}

function Lancar({ d, desc, parcela, n, onFechar }) {
  const [cartao, setCartao] = useState((d.cartoes[0] || {}).id);
  const [cat, setCat] = useState(null);
  const [essencial, setEssencial] = useState(false);
  return html`<${Folha} titulo="Lançar no Cartão fixo" onFechar=${onFechar}>
    <span style="font-size:14px">${desc}: ${brl(parcela)} por mês, parcela 1 de ${n}.</span>
    <label class="rotulo">Cartão<select class="entrada" value=${cartao} onChange=${(e) => setCartao(e.target.value)}>${d.cartoes.map((x) => html`<option value=${x.id}>${x.nome}</option>`)}</select></label>
    <${Escolha} rotulo="Categoria" valor=${cat} onEscolher=${setCat} opcoes=${d.categorias.map((x) => ({ valor: x.id, rotulo: x.nome }))} />
    <${Escolha} rotulo="Tipo" valor=${essencial ? 'Essencial' : 'Não essencial'} onEscolher=${(v) => setEssencial(v === 'Essencial')} opcoes=${['Essencial', 'Não essencial']} />
    <button class="btn" onClick=${async () => { await inserir('fixos', { descricao: desc, cartao_id: cartao, tipo_pagamento: 'Parcelado próprio', categoria_id: cat, essencial,
      valor: parcela, parcela_atual: 1, parcelas_total: n, lancado: false }); onFechar(); location.hash = 'cartao'; }}>Lançar</button>
  <//>`;
}
