// Todos os cálculos do app ficam aqui, para as telas mostrarem sempre os mesmos números.
import { soma } from './lib.js';

export function calcular(d) {
  const abastPor = {};
  d.abastecimentos.forEach((a) => { abastPor[a.fixo_id] = (abastPor[a.fixo_id] || 0) + Number(a.valor); });
  const usadoVerba = (f) => abastPor[f.id] || 0;
  const faltaVerba = (f) => Math.max(0, Number(f.valor) - usadoVerba(f));
  const fixoALancar = (f) => (f.verba ? faltaVerba(f) : f.lancado ? 0 : Number(f.valor));
  const totalFixoALancar = soma(d.fixos, fixoALancar);

  const devPorFixo = {};
  d.devedores.forEach((x) => { if (x.fixo_id) devPorFixo[x.fixo_id] = (devPorFixo[x.fixo_id] || 0) + Number(x.valor); });
  const minhaParte = (f) => Math.max(0, Number(f.valor) - (devPorFixo[f.id] || 0));
  const dividida = (f) => !!devPorFixo[f.id];

  const comprasValidas = d.compras.filter((c) => !c.estornada && c.modo !== 'ignorar');
  const comprasDoCartao = (cartaoId) => soma(comprasValidas.filter((c) => c.cartao_id === cartaoId), (c) => c.valor);

  const valorOrc = (o) => {
    if (o.auto === 'fixo') return totalFixoALancar;
    if (o.auto === 'fatura' && !o.valor_manual) return comprasDoCartao(o.cartao_id);
    return Number(o.valor);
  };
  const aPagarOrc = (o) => (o.pago ? 0 : valorOrc(o));

  const saldoContas = soma(d.saldos, (s) => s.valor);
  const ganhosAReceber = soma(d.ganhos.filter((g) => !g.recebido), (g) => g.valor);
  const devedoresAReceber = soma(d.devedores.filter((x) => !x.pago), (x) => x.valor);
  const entradas = saldoContas + ganhosAReceber + devedoresAReceber;
  const contasAPagar = soma(d.orcamento, aPagarOrc);
  const disponivel = entradas - contasAPagar;

  const hoje = new Date();
  const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
  const semanas = Math.max(1, Math.ceil((ultimoDia - hoje.getDate() + 1) / 7));
  const porSemana = disponivel / semanas;
  const investimento = soma(d.orcamento.filter((o) => o.tipo === 'Investimento' && !o.pago), (o) => o.valor);
  const renda = soma(d.ganhos, (g) => g.valor);

  // ---- Custo de Vida: só o que é seu ----
  const catPorId = Object.fromEntries(d.categorias.map((c) => [c.id, c]));
  const itensCusto = [];
  d.orcamento.forEach((o) => {
    if (o.auto || o.tipo === 'Investimento' || o.tipo === 'Cartão') return;
    itensCusto.push({ desc: o.descricao, origem: 'Orçamento', valor: Number(o.valor), categoria_id: o.categoria_id, essencial: o.tipo === 'Essencial', doFixo: false });
  });
  d.fixos.forEach((f) => {
    if (f.tipo_pagamento === 'Parcelado terceiros') return;
    const v = f.verba ? Number(f.valor) : minhaParte(f);
    if (v <= 0) return;
    itensCusto.push({ desc: f.descricao + (dividida(f) ? ' (sua parte)' : f.verba ? ' (verba)' : ''), origem: 'Cartão fixo', valor: v, categoria_id: f.categoria_id, essencial: f.essencial, doFixo: true });
  });
  const custoVida = soma(itensCusto, (i) => i.valor);
  const custoFixo = soma(itensCusto.filter((i) => i.doFixo), (i) => i.valor);
  const custoEssencial = soma(itensCusto.filter((i) => i.essencial), (i) => i.valor);
  const porCategoria = agrupar(itensCusto, catPorId, custoVida);

  // ---- Parcelados próprios (sua parte) ----
  const parcelados = d.fixos
    .filter((f) => f.tipo_pagamento === 'Parcelado próprio' && f.parcelas_total)
    .map((f) => ({ id: f.id, desc: f.descricao + (dividida(f) ? ' (sua parte)' : ''), valor: minhaParte(f), pa: f.parcela_atual || 1, pt: f.parcelas_total }));

  return {
    usadoVerba, faltaVerba, fixoALancar, totalFixoALancar, minhaParte, dividida, devPorFixo,
    valorOrc, aPagarOrc, comprasDoCartao, comprasValidas,
    saldoContas, ganhosAReceber, devedoresAReceber, entradas, contasAPagar, disponivel,
    semanas, porSemana, investimento, renda,
    itensCusto, custoVida, custoFixo, custoEssencial, custoNaoEssencial: custoVida - custoEssencial, porCategoria,
    parcelados, catPorId
  };
}

export function agrupar(itens, catPorId, total) {
  const g = {};
  itens.forEach((i) => {
    const k = i.categoria_id || 'sem';
    (g[k] = g[k] || { id: k, itens: [], total: 0 });
    g[k].itens.push(i); g[k].total += i.valor;
  });
  return Object.values(g)
    .map((x) => {
      const c = catPorId[x.id];
      return { ...x, nome: c ? c.nome : 'Sem categoria', bg: c ? c.cor_bg : '#F1F5F9', fg: c ? c.cor_fg : '#334155',
        pct: total > 0 ? Math.round((x.total / total) * 100) : 0, itens: x.itens.sort((a, b) => b.valor - a.valor) };
    })
    .sort((a, b) => b.total - a.total);
}

// Projeção do Custo de Vida para os próximos meses (mês 0 = mês atual).
// Supõe que contas que se repetem e fixos recorrentes mantêm o valor; parcelados próprios saem quando terminam.
export function projetar(d, c, meses = 12) {
  const fixos = d.fixos.filter((f) => f.tipo_pagamento !== 'Parcelado terceiros');
  const contas = d.orcamento.filter((o) => !o.auto && o.tipo !== 'Investimento' && o.tipo !== 'Cartão');
  return Array.from({ length: meses }, (_, k) => {
    const itens = [];
    contas.forEach((o) => {
      if (k > 0 && !o.repete) return;
      itens.push({ desc: o.descricao, origem: 'Orçamento', valor: Number(o.valor), categoria_id: o.categoria_id, essencial: o.tipo === 'Essencial' });
    });
    fixos.forEach((f) => {
      let nota = '';
      if (f.parcelas_total) {
        const pa = (f.parcela_atual || 1) + k;
        if (pa > f.parcelas_total) return;
        nota = ` · ${pa}/${f.parcelas_total}`;
      }
      const v = f.verba ? Number(f.valor) : c.minhaParte(f);
      if (v <= 0) return;
      itens.push({ desc: f.descricao + (c.dividida(f) ? ' (sua parte)' : '') + nota, origem: 'Cartão fixo', valor: v, categoria_id: f.categoria_id, essencial: f.essencial });
    });
    itens.sort((a, b) => b.valor - a.valor);
    return { k, itens, total: itens.reduce((s, i) => s + i.valor, 0) };
  });
}
