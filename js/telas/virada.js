import { html, useState, sb, brl, NOMES_MES } from '../lib.js';
import { carregar } from '../dados.js';

export function Virada({ d, ir }) {
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState(null);
  const prox = d.mes.mes === 12 ? { ano: d.mes.ano + 1, mes: 1 } : { ano: d.mes.ano, mes: d.mes.mes + 1 };
  const nomeProx = NOMES_MES[prox.mes - 1];
  const jaExiste = d.meses.some((m) => m.ano === prox.ano && m.mes === prox.mes);
  const terminou = (x) => x.parcelas_total && (x.parcela_atual || 1) >= x.parcelas_total;
  const avancam = d.fixos.filter((f) => f.parcelas_total && !terminou(f));
  const saem = d.fixos.filter(terminou);
  const pes = Object.fromEntries(d.pessoas.map((p) => [p.id, p.nome]));
  const nomeDev = (x) => (pes[x.pessoa_id] || '—') + ' · ' + x.descricao;
  const naoRepetem = d.orcamento.filter((o) => !o.repete);

  const executar = async () => {
    setRodando(true); setErro(null);
    try {
      const casa_id = d.casa.id;
      const ins = async (t, linhas) => { if (!linhas.length) return []; const { data, error } = await sb.from(t).insert(linhas).select(); if (error) throw error; return data; };
      const { data: novo, error: e1 } = await sb.from('meses').insert({ casa_id, ano: prox.ano, mes: prox.mes }).select().single();
      if (e1) throw e1;
      const base = { casa_id, mes_id: novo.id };
      const limpa = ({ id, mes_id, casa_id: _c, ...r }) => r;

      await ins('saldos', d.saldos.map((s) => ({ ...limpa(s), ...base, valor: 0 })));
      await ins('ganhos', d.ganhos.map((g) => ({ ...limpa(g), ...base, recebido: false })));
      await ins('orcamento', d.orcamento.filter((o) => o.repete).map((o) => ({ ...limpa(o), ...base, pago: false,
        ...(o.auto === 'fatura' ? { valor: 0, valor_manual: false } : {}) })));

      const mapa = {};
      const fixosVao = d.fixos.filter((f) => !terminou(f));
      const novosFixos = await ins('fixos', fixosVao.map((f) => ({ ...limpa(f), ...base, lancado: false,
        parcela_atual: f.parcelas_total ? (f.parcela_atual || 1) + 1 : f.parcela_atual })));
      fixosVao.forEach((f, i) => { mapa[f.id] = novosFixos[i].id; });

      // devedores: nenhum é apagado
      await ins('devedores', d.devedores.map((x) => {
        const r = { ...limpa(x), ...base, fixo_id: x.fixo_id ? mapa[x.fixo_id] || null : null };
        if (x.recorrencia === 'mensal') r.pago = false;
        if (x.recorrencia === 'parcelado' && !terminou(x)) { r.parcela_atual = (x.parcela_atual || 1) + 1; r.pago = false; }
        return r;
      }));

      // compras ainda sem mês ficam no mês que está fechando
      await sb.from('compras').update({ mes_id: d.mes.id }).is('mes_id', null).eq('casa_id', casa_id);
      await carregar(novo.id);
      ir('inicio');
    } catch (e) {
      console.error(e); setErro(e.message || String(e)); setRodando(false);
    }
  };

  const Lista = ({ titulo, cor = 'var(--suave)', itens }) => itens.length ? html`<div style="display:flex;flex-direction:column;gap:4px;padding-top:8px;border-top:1px solid var(--linha)">
    <span style=${{ fontSize: '12px', fontWeight: 600, color: cor }}>${titulo}</span>${itens.map((t) => html`<span style="font-size:13px">${t}</span>`)}</div>` : null;

  return html`
    <div class="topo"><div><a href="#inicio" class="sub" style="font-weight:600;color:var(--acento)">← Início</a><h1>Criar ${nomeProx}</h1>
      <span class="muted">Revise o que muda. ${NOMES_MES[d.mes.mes - 1]} fica guardado.</span></div></div>
    <div class="grade">
      <section class="card"><h2>Automático</h2>
        <span style="font-size:13px;line-height:1.5">✓ Fixos, contas e salários voltam para “não pago”<br />✓ Saldos das contas zerados<br />✓ Faturas começam em R$ 0 e sobem com as compras<br />✓ Verbas (ex.: Gasolina, Limpeza) voltam cheias<br />✓ Valores editados passam como estão</span>
        ${naoRepetem.length > 0 && html`<${Lista} titulo="NÃO VÃO (marcadas como “só neste mês”)" itens=${naoRepetem.map((o) => o.descricao)} />`}
      </section>
      <section class="card"><h2>Parcelas</h2>
        <${Lista} titulo="AVANÇAM" itens=${avancam.map((f) => `${f.descricao}: ${f.parcela_atual || 1} → ${(f.parcela_atual || 1) + 1} de ${f.parcelas_total}`)} />
        <${Lista} titulo="TERMINARAM E SAEM" cor="var(--vermelho)" itens=${saem.map((f) => `${f.descricao} (${f.parcela_atual}/${f.parcelas_total}) · −${brl(f.valor)}`)} />
      </section>
      <section class="card" style="grid-column:1/-1"><h2>Devedores: todos passam para ${nomeProx}</h2>
        <span class="muted">A virada nunca apaga devedor. Só muda o status conforme o tipo.</span>
        <${Lista} titulo="MENSAL · volta como “não pago”" cor="#3730A3" itens=${d.devedores.filter((x) => x.recorrencia === 'mensal').map(nomeDev)} />
        <${Lista} titulo="PARCELADO · avança a parcela e volta como “não pago”" cor="#3730A3" itens=${d.devedores.filter((x) => x.recorrencia === 'parcelado').map((x) => nomeDev(x) + ` (${x.parcela_atual || 1} → ${terminou(x) ? 'terminou' : (x.parcela_atual || 1) + 1} de ${x.parcelas_total})`)} />
        <${Lista} titulo="AVULSO EM ABERTO · continua devendo" cor="#92400E" itens=${d.devedores.filter((x) => x.recorrencia === 'avulso' && !x.pago).map(nomeDev)} />
        <${Lista} titulo="AVULSO PAGO · continua na lista como pago" itens=${d.devedores.filter((x) => x.recorrencia === 'avulso' && x.pago).map(nomeDev)} />
      </section>
    </div>
    ${erro && html`<div class="alerta ruim">Não consegui criar o mês: ${erro}</div>`}
    ${jaExiste ? html`<div class="alerta ruim">${nomeProx} já foi criado. Para ver, troque o mês no topo da tela Início.</div>`
      : html`<button class="btn" style="padding:15px" disabled=${rodando} onClick=${executar}>${rodando ? 'Criando…' : 'Criar ' + nomeProx}</button>`}`;
}
