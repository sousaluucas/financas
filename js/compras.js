// O que acontece quando uma compra capturada é confirmada (pelo menu do atalho ou pela tela de revisão).
import { estado, inserir, atualizar } from './dados.js';

const r2 = (n) => Math.round(n * 100) / 100;

export async function processarCompra(compra, escolha) {
  const f = { ...compra, ...escolha };
  const n = Number(f.parcelas) || 1;
  const patch = { categoria_id: f.categoria_id || null, modo: f.modo, parcelas: n > 1 ? n : null, pessoa_id: f.pessoa_id || null,
    estornada: !!f.estornada, cartao_id: f.cartao_id || null, mes_id: estado.mes.id };

  // parcelado próprio: vira item do Cartão fixo (parcela 1/n)
  if (f.modo === 'parcelado' && !compra.fixo_id && n > 1) {
    const fx = await inserir('fixos', { descricao: compra.estabelecimento, cartao_id: f.cartao_id, tipo_pagamento: 'Parcelado próprio',
      categoria_id: f.categoria_id || null, essencial: true, valor: r2(compra.valor / n), parcela_atual: 1, parcelas_total: n, lancado: true });
    if (fx) patch.fixo_id = fx.id;
  }
  // compra de outra pessoa: vira devedor (e parcelado de terceiros no Cartão fixo, se for parcelada)
  if (f.modo === 'terceiro' && f.pessoa_id && !compra.fixo_id && !(compra.modo === 'terceiro' && compra.mes_id)) {
    let fixoId = null;
    if (n > 1) {
      const fx = await inserir('fixos', { descricao: compra.estabelecimento, cartao_id: f.cartao_id, tipo_pagamento: 'Parcelado terceiros',
        categoria_id: f.categoria_id || null, essencial: false, valor: r2(compra.valor / n), parcela_atual: 1, parcelas_total: n, lancado: true });
      fixoId = fx && fx.id; patch.fixo_id = fixoId;
    }
    await inserir('devedores', { pessoa_id: f.pessoa_id, descricao: compra.estabelecimento, valor: r2(compra.valor / n),
      recorrencia: n > 1 ? 'parcelado' : 'avulso', parcela_atual: n > 1 ? 1 : null, parcelas_total: n > 1 ? n : null, fixo_id: fixoId });
  }
  if (f.abaterVerba) await inserir('abastecimentos', { fixo_id: f.abaterVerba, valor: compra.valor, data: compra.quando.slice(0, 10), compra_id: compra.id });
  await atualizar('compras', compra.id, patch);
}

// Compras que chegaram pelo atalho já com a escolha feita: processa uma vez, ao abrir o app no mês atual.
export async function processarNovas() {
  if (!estado.mes || estado.mes.id !== estado.meses[0].id) return;
  const novas = estado.compras.filter((c) => !c.mes_id && c.modo !== 'revisar');
  for (const c of novas) await processarCompra(c, {});
}
