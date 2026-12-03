import { html, useState, brl, Tag, CORES, MES_CURTO, NOMES_MES } from '../lib.js';
import { calcular, projetar, agrupar } from '../calc.js';
import { CustoPorCategoria } from './custo.js';
import { Historico } from './historico.js';
import { Simulador } from './simulador.js';
import { atualizar, inserir, remover } from '../dados.js';
import { Escolha, Folha, BotaoExcluir } from '../componentes.js';

export function Analise({ d, aba, ir }) {
  const [mesSel, setMesSel] = useState(0);
  const [projSel, setProjSel] = useState(0);
  const [projCat, setProjCat] = useState(null);
  if (aba === 'analise/categorias') return html`<${Categorias} d=${d} ir=${ir} />`;
  if (aba === 'analise/simular') return html`<${Simulador} d=${d} />`;
  const c = calcular(d);


  const P = c.parcelados;
  const pMes = P.reduce((s, p) => s + p.valor, 0);
  const pTotal = P.reduce((s, p) => s + p.valor * (p.pt - p.pa + 1), 0);
  const ult = P.filter((p) => p.pa === p.pt), pen = P.filter((p) => p.pa === p.pt - 1);
  const rot = (k) => MES_CURTO[(d.mes.mes - 1 + k) % 12];
  const horizonte = Math.max(1, ...P.map((p) => p.pt - p.pa + 1));
  const meses = Array.from({ length: Math.min(12, horizonte) }, (_, k) => P.reduce((s, p) => s + (p.pa + k <= p.pt ? p.valor : 0), 0));
  const mMax = Math.max(1, ...meses);
  const k = Math.min(mesSel, meses.length - 1);
  const ant = k > 0 ? meses[k - 1] : null;
  const ativos = P.filter((p) => p.pa + k <= p.pt);
  const proj = projetar(d, c, 12);
  const pMax = Math.max(1, ...proj.map((m) => m.total));
  const pk = proj[projSel];
  const gruposProj = agrupar(pk.itens, c.catPorId, pk.total);
  const maxProj = Math.max(1, ...gruposProj.map((x) => x.total));
  const nomeMes = (k) => NOMES_MES[(d.mes.mes - 1 + k) % 12] + ' de ' + (d.mes.ano + Math.floor((d.mes.mes - 1 + k) / 12));

  return html`
    <div class="topo"><div><h1>Análise</h1></div>
      <div style="display:flex;gap:8px"><button class="btn" onClick=${() => ir('analise/simular')}>Simular compra</button>
      <button class="btn sec" onClick=${() => ir('analise/categorias')}>Categorias</button></div></div>
    <div class="grade">
      <${CustoPorCategoria} c=${c} titulo="Gasto por categoria" />

      <section class="card">
        <div class="linha-titulo"><h2>Custo de Vida nos próximos 12 meses</h2></div>
        <span class="muted">Projeção com as contas que se repetem e o Cartão fixo; parcelados saem quando terminam. Toque numa barra.</span>
        <span style="font-size:13px;color:#3F4652"><b>${nomeMes(projSel)}: ${brl(pk.total)}</b>${projSel > 0 ? (pk.total < proj[0].total ? ' · ' + brl(proj[0].total - pk.total) + ' a menos que hoje' : pk.total > proj[0].total ? ' · ' + brl(pk.total - proj[0].total) + ' a mais que hoje' : ' · igual a hoje') : ' · mês atual'}</span>
        <div style="display:flex;align-items:flex-end;gap:4px;height:140px;border-bottom:1px solid #D9DDE3">
          ${proj.map((m) => html`<button onClick=${() => setProjSel(m.k)} title=${nomeMes(m.k) + ': ' + brl(m.total)} aria-label=${nomeMes(m.k) + ': ' + brl(m.total)}
            style="flex:1;height:100%;display:flex;align-items:flex-end;background:none;border:none;padding:0;cursor:pointer">
            <span style=${{ display: 'block', width: '100%', height: Math.max(2, (m.total / pMax) * 100) + '%', background: m.k === projSel ? '#4F46E5' : '#C7D2FE', borderRadius: '4px 4px 0 0' }}></span></button>`)}
        </div>
        <div style="display:flex;gap:4px">${proj.map((m) => html`<span style="flex:1;text-align:center;font-size:10px;color:var(--suave)">${rot(m.k)}</span>`)}</div>
        <b style="font-size:13px">Despesas em ${rot(projSel)} por categoria · ${pk.itens.length} lançamentos</b>
        <div class="lista">${gruposProj.map((g) => html`<div style="border-bottom:1px solid var(--linha)">
          <button onClick=${() => setProjCat(projCat === g.id ? null : g.id)} aria-expanded=${projCat === g.id} title=${g.nome + ': ' + brl(g.total)}
            style="width:100%;display:flex;flex-direction:column;gap:6px;background:none;border:none;padding:10px 0;cursor:pointer;text-align:left">
            <span style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span style="display:flex;align-items:center;gap:6px"><${Tag} t=${g.nome} bg=${g.bg} fg=${g.fg} /><span class="muted">${g.pct}%</span></span>
              <span class="valor">${brl(g.total)} <span class="muted">${projCat === g.id ? '▴' : '▾'}</span></span></span>
            <span class="barra" style="height:10px"><div style=${{ width: (g.total / maxProj) * 100 + '%' }}></div></span>
          </button>
          ${projCat === g.id && html`<div style="display:flex;flex-direction:column;gap:6px;padding:0 0 12px 10px">${g.itens.map((i) =>
            html`<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#3F4652"><span>${i.desc} <span class="muted">· ${i.origem}</span></span><span>${brl(i.valor)}</span></div>`)}</div>`}
        </div>`)}</div>
      </section>

      <${Historico} d=${d} />

      <section class="card">
        <h2>Meus parcelados</h2>
        <div class="mini" style="grid-template-columns:1fr 1fr">
          <div><span>Por mês</span><b>${brl(pMes)}</b><span class="muted">${P.length} compras</span></div>
          <div><span>Falta pagar no total</span><b>${brl(pTotal)}</b><span class="muted">parcelas restantes</span></div>
          <div style="background:#ECFDF5"><span style="color:#166534">Na última parcela</span><b style="color:#14532D">${brl(ult.reduce((s, p) => s + p.valor, 0))}</b><span class="muted">${ult.map((p) => p.desc).join(', ') || 'nenhuma'}</span></div>
          <div style="background:#FFFBEB"><span style="color:#92400E">Na penúltima</span><b style="color:#78350F">${brl(pen.reduce((s, p) => s + p.valor, 0))}</b><span class="muted">${pen.map((p) => p.desc).join(', ') || 'nenhuma este mês'}</span></div>
        </div>
        <b style="font-size:13px">Parcelas por mês daqui pra frente</b>
        <span style="font-size:12px;color:#3F4652">${rot(k)}: ${brl(meses[k])}${ant !== null && ant !== meses[k] ? (meses[k] < ant ? ' · alivia ' : ' · sobe ') + brl(Math.abs(ant - meses[k])) : ''}</span>
        <div style="display:flex;align-items:flex-end;gap:4px;height:120px;border-bottom:1px solid #D9DDE3">
          ${meses.map((v, i) => html`<button onClick=${() => setMesSel(i)} title=${rot(i) + ': ' + brl(v)} aria-label=${rot(i) + ': ' + brl(v)}
            style="flex:1;height:100%;display:flex;align-items:flex-end;background:none;border:none;padding:0;cursor:pointer">
            <span style=${{ display: 'block', width: '100%', height: Math.max(2, (v / mMax) * 100) + '%', background: i === k ? '#4F46E5' : '#C7D2FE', borderRadius: '4px 4px 0 0' }}></span></button>`)}
        </div>
        <div style="display:flex;gap:4px">${meses.map((_, i) => html`<span style="flex:1;text-align:center;font-size:10px;color:var(--suave)">${rot(i)}</span>`)}</div>
        <b style="font-size:13px">Parcelas em ${rot(k)} · ${ativos.length} ${ativos.length === 1 ? 'lançamento' : 'lançamentos'}</b>
        ${ativos.map((p) => { const pa = p.pa + k, falta = p.pt - pa;
          return html`<div style="display:flex;flex-direction:column;gap:5px">
            <div style="display:flex;justify-content:space-between;font-size:13px"><span style="font-weight:500">${p.desc} <span class="muted">· ${pa} de ${p.pt}</span></span><b>${brl(p.valor)}/mês</b></div>
            <div class="barra" style="height:6px"><div style=${{ width: (pa / p.pt) * 100 + '%', background: falta === 0 ? '#10B981' : falta === 1 ? '#F59E0B' : '#4F46E5' }}></div></div>
            <span class="muted">${falta === 0 ? 'Última parcela — sai no mês seguinte' : falta === 1 ? 'Penúltima parcela · termina em ' + rot(k + 1) : 'Termina em ' + rot(k + falta) + ' · faltam ' + brl(p.valor * (falta + 1))}</span>
          </div>`; })}
      </section>
    </div>`;
}

function Categorias({ d, ir }) {
  const [nome, setNome] = useState('');
  const [cor, setCor] = useState(0);
  const [tipo, setTipo] = useState('Essencial');
  const [editando, setEditando] = useState(null);
  const uso = (id) => d.orcamento.filter((o) => o.categoria_id === id).length + d.fixos.filter((f) => f.categoria_id === id).length + d.compras.filter((x) => x.categoria_id === id).length;
  const adicionar = async () => { if (nome.trim()) { await inserir('categorias', { nome: nome.trim(), cor_bg: CORES[cor][1], cor_fg: CORES[cor][2], tipo_padrao: tipo }); setNome(''); } };

  return html`
    <div class="topo"><div><a href="#analise" class="sub" style="font-weight:600;color:var(--acento)">← Análise</a><h1>Categorias</h1></div></div>
    <div class="grade">
      <section class="card">
        <h2>Nova categoria</h2>
        <label class="rotulo">Nome<input class="entrada" placeholder="Ex.: Pets, Saúde, Educação" value=${nome} onInput=${(e) => setNome(e.target.value)} /></label>
        <${SeletorCor} valor=${cor} onEscolher=${setCor} />
        <${Escolha} rotulo="Tipo sugerido" valor=${tipo} onEscolher=${setTipo} opcoes=${['Essencial', 'Não essencial']} />
        <span class="muted">O tipo sugerido só vem marcado quando você cria um lançamento. Em cada conta ou fixo você escolhe o tipo livremente: uma compra pode ser essencial e outra não.</span>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <span class="muted">Prévia: <${Tag} t=${nome.trim() || 'Nova categoria'} bg=${CORES[cor][1]} fg=${CORES[cor][2]} /></span>
          <button class="btn" onClick=${adicionar}>Adicionar</button></div>
      </section>
      <section class="card">
        <div class="lista">${d.categorias.map((ct) => html`<div class="item">
          <div class="info" onClick=${() => setEditando(ct.id)} style="flex-direction:row;align-items:center;gap:10px">
            <${Tag} t=${ct.nome} bg=${ct.cor_bg} fg=${ct.cor_fg} /><span class="muted">${uso(ct.id)} itens · sugere ${ct.tipo_padrao}</span></div></div>`)}</div>
        <span class="muted">Toque numa categoria para mudar nome ou cor. Só dá para excluir categoria sem itens.</span>
      </section>
    </div>
    ${editando && html`<${EditarCategoria} ct=${d.categorias.find((x) => x.id === editando)} emUso=${uso(editando)} onFechar=${() => setEditando(null)} />`}`;
}

const SeletorCor = ({ valor, onEscolher }) => html`<div class="rotulo">Cor<div class="chips">${CORES.map(([n, bg, fg], i) =>
  html`<button aria-label=${n} title=${n} onClick=${() => onEscolher(i)} style=${{ width: '36px', height: '36px', borderRadius: '18px', background: bg, color: fg,
    border: '2px solid ' + (i === valor ? fg : 'transparent'), cursor: 'pointer', fontWeight: 700 }}>${i === valor ? '✓' : ''}</button>`)}</div></div>`;

function EditarCategoria({ ct, emUso, onFechar }) {
  const [nome, setNome] = useState(ct.nome);
  const [cor, setCor] = useState(Math.max(0, CORES.findIndex((x) => x[1] === ct.cor_bg)));
  const [tipo, setTipo] = useState(ct.tipo_padrao);
  return html`<${Folha} titulo="Editar categoria" onFechar=${onFechar}>
    <label class="rotulo">Nome<input class="entrada" value=${nome} onInput=${(e) => setNome(e.target.value)} /></label>
    <${SeletorCor} valor=${cor} onEscolher=${setCor} />
    <${Escolha} rotulo="Tipo sugerido" valor=${tipo} onEscolher=${setTipo} opcoes=${['Essencial', 'Não essencial', 'Investimento', 'Cartão']} />
    <button class="btn" onClick=${async () => { await atualizar('categorias', ct.id, { nome: nome.trim() || ct.nome, cor_bg: CORES[cor][1], cor_fg: CORES[cor][2], tipo_padrao: tipo }); onFechar(); }}>Salvar</button>
    ${emUso === 0 ? html`<${BotaoExcluir} confirmar=${`Excluir a categoria “${ct.nome}”?`} onExcluir=${async () => { await remover('categorias', ct.id); onFechar(); }} />`
      : html`<span class="muted">Esta categoria tem ${emUso} itens. Mude a categoria deles antes de excluir.</span>`}
  <//>`;
}
