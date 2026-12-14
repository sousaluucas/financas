import { html, useState, brl, num, Tag, PAGTO_COR, NOMES_MES } from '../lib.js';
import { calcular } from '../calc.js';
import { atualizar, inserir, remover, aviso } from '../dados.js';
import { processarCompra } from '../compras.js';
import { Check, CampoValor, Folha, Escolha, Interruptor, TagCat, TagTipo, BotaoExcluir } from '../componentes.js';

const PAGTOS = ['Assinatura', 'Recorrente', 'Parcelado próprio', 'Parcelado terceiros', 'Doação'];

export function Cartao({ d, aba, ir }) {
  const fatura = aba === 'cartao/fatura';
  return html`
    <div class="topo"><div><h1>Cartão</h1></div></div>
    <div class="segmento" role="tablist">
      <button role="tab" aria-selected=${!fatura} class=${!fatura ? 'on' : ''} onClick=${() => ir('cartao')}>Cartão fixo</button>
      <button role="tab" aria-selected=${fatura} class=${fatura ? 'on' : ''} onClick=${() => ir('cartao/fatura')}>Fatura</button>
    </div>
    ${fatura ? html`<${Fatura} d=${d} />` : html`<${Fixos} d=${d} />`}`;
}

// ======================= Cartão fixo =======================
function Fixos({ d }) {
  const c = calcular(d);
  const [filtro, setFiltro] = useState('all');
  const [editando, setEditando] = useState(null);
  const cartao = Object.fromEntries(d.cartoes.map((x) => [x.id, x]));
  const verbas = d.fixos.filter((f) => f.verba);
  const comprometido = d.fixos.reduce((s, f) => s + Number(f.valor), 0);
  const vis = d.fixos.filter((f) => !f.verba)
    .filter((f) => filtro === 'all' || (filtro === 'pend' ? !f.lancado : !!f.parcelas_total));

  // agrupado como no Orçamento: por categoria (maior total primeiro), "Parcelado terceiros" num grupo próprio no fim.
  // Ordem fixa: pelo valor do item, para nada mudar de lugar quando você marca como lançado.
  const grupos = {};
  vis.forEach((f) => { const k = f.tipo_pagamento === 'Parcelado terceiros' ? 'terceiros' : (f.categoria_id || 'sem'); (grupos[k] = grupos[k] || []).push(f); });
  const listaGrupos = Object.entries(grupos).map(([k, itens]) => ({
    k, cat: c.catPorId[k], terceiros: k === 'terceiros',
    itens: itens.sort((a, b) => Number(b.valor) - Number(a.valor) || a.descricao.localeCompare(b.descricao)),
    falta: itens.reduce((s, f) => s + (f.lancado ? 0 : Number(f.valor)), 0),
    peso: itens.reduce((s, f) => s + Number(f.valor), 0),
  })).sort((a, b) => (a.terceiros - b.terceiros) || b.peso - a.peso || ((a.cat || {}).nome || '').localeCompare((b.cat || {}).nome || ''));
  const pgT = PAGTO_COR['Parcelado terceiros'] || [];

  return html`
    <div class="grade alinhada">
      <section class="card">
        <div class="linha-titulo"><h2>Resumo</h2><button class="btn claro" style="padding:8px 12px" onClick=${() => setEditando('novo')}>+ Novo</button></div>
        <div class="mini">
          <div><span>Comprometido</span><b>${brl(comprometido)}</b></div>
          <div style="background:#FFF4ED"><span style="color:#9A3412">Ainda a lançar</span><b style="color:#9A3412">${brl(c.totalFixoALancar)}</b></div>
        </div>
      </section>
      ${verbas.map((f) => html`<${Verba} d=${d} c=${c} f=${f} onEditar=${() => setEditando(f.id)} />`)}
      <section class="card" style="grid-column:1/-1">
        <div class="chips">${[['all', 'Todos'], ['pend', 'A lançar'], ['parc', 'Parcelados']].map(([k, t]) =>
          html`<button class=${'chip' + (filtro === k ? ' on' : '')} onClick=${() => setFiltro(k)}>${t}</button>`)}</div>
        <span class="muted">Já caiu na fatura? Marque como lançado. Toque no valor para editar.</span>
        ${!vis.length && html`<span class="muted">Nada por aqui.</span>`}
      </section>
      ${listaGrupos.map((g) => html`<section class="card" key=${g.k}>
        <div class="linha-titulo">${g.terceiros ? html`<${Tag} t="Parcelado terceiros" bg=${pgT[0]} fg=${pgT[1]} />`
          : g.cat ? html`<${Tag} t=${g.cat.nome} bg=${g.cat.cor_bg} fg=${g.cat.cor_fg} />` : html`<${Tag} t="Sem categoria" />`}
          <span class="muted">a lançar <b style="color:var(--tinta);font-size:14px">${brl(g.falta)}</b></span></div>
        <div class="lista">
          ${g.itens.map((f) => {
            const cart = cartao[f.cartao_id], pg = PAGTO_COR[f.tipo_pagamento] || [];
            const div = c.dividida(f) && !g.terceiros;
            return html`<div class="item" key=${f.id}>
              <div class="info" onClick=${() => setEditando(f.id)}>
                <span class="desc">${f.descricao}</span>
                ${div && html`<span style="font-size:12px;color:var(--acento-escuro);font-weight:500">Sua parte ${brl(c.minhaParte(f))}</span>`}
                <span class="tags">
                  ${cart && html`<${Tag} t=${cart.nome} bg=${cart.cor_bg} fg=${cart.cor_fg} />`}
                  ${!g.terceiros && html`<${Tag} t=${f.tipo_pagamento} bg=${pg[0]} fg=${pg[1]} />`}
                  ${g.terceiros && html`<${TagCat} c=${c.catPorId[f.categoria_id]} />`}
                  ${!g.terceiros && html`<${TagTipo} t=${f.essencial ? 'Essencial' : 'Não essencial'} />`}
                  ${f.parcelas_total && html`<${Tag} t=${(f.parcela_atual || 1) + '/' + f.parcelas_total} />`}
                  ${div && html`<${Tag} t="Dividida" bg="#E0E7FF" fg="#3730A3" />`}
                </span>
              </div>
              <${CampoValor} valor=${f.valor} cor=${f.lancado ? 'var(--apagado)' : undefined} onSalvar=${(v) => atualizar('fixos', f.id, { valor: v })} />
              <${Check} on=${f.lancado} rotulo="Marcar como lançado" onClick=${() => atualizar('fixos', f.id, { lancado: !f.lancado })} />
            </div>`;
          })}
        </div>
      </section>`)}
    </div>
    ${editando && html`<${EditarFixo} d=${d} c=${c} fixo=${editando === 'novo' ? null : d.fixos.find((x) => x.id === editando)} onFechar=${() => setEditando(null)} />`}`;
}

function Verba({ d, c, f, onEditar }) {
  const [txt, setTxt] = useState('');
  const usado = c.usadoVerba(f), falta = c.faltaVerba(f);
  const itens = d.abastecimentos.filter((a) => a.fixo_id === f.id);
  const abater = async () => { const v = num(txt); if (v > 0) { await inserir('abastecimentos', { fixo_id: f.id, valor: v, data: new Date().toISOString().slice(0, 10) }); setTxt(''); } };
  return html`<section class="card">
    <div class="linha-titulo"><h2 style="cursor:pointer" onClick=${onEditar}>${f.descricao} <span class="muted">· verba do mês</span></h2>
      <span class="muted">falta <b style="font-size:15px;color:var(--tinta)">${brl(falta)}</b></span></div>
    <div class="barra"><div style=${{ width: Math.min(100, (usado / (Number(f.valor) || 1)) * 100) + '%' }}></div></div>
    <div style="display:flex;justify-content:space-between" class="muted"><span>Usado ${brl(usado)} · ${itens.length} ${itens.length === 1 ? 'lançamento' : 'lançamentos'}</span><span>Verba ${brl(f.valor)}</span></div>
    <div class="chips">${itens.map((a) => html`<button class="tag" style="background:#EEF0FF;color:#3730A3;border:none;cursor:pointer"
      title="Toque para remover" onClick=${() => confirm('Remover este lançamento de ' + brl(a.valor) + '?') && remover('abastecimentos', a.id)}>
      ${a.data.slice(8, 10)}/${a.data.slice(5, 7)} · ${brl(a.valor)} ✕</button>`)}</div>
    <div style="display:flex;gap:8px">
      <input class="entrada" style="flex:1;min-width:0" inputmode="decimal" placeholder=${/gasolin|combust/i.test(f.descricao) ? 'Valor abastecido' : 'Valor gasto'} value=${txt} onInput=${(e) => setTxt(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && abater()} />
      <button class="btn" onClick=${abater}>Abater</button>
    </div>
    <span class="muted">Na virada de mês, a verba volta cheia.</span>
  </section>`;
}

function EditarFixo({ d, c, fixo, onFechar }) {
  const novo = !fixo;
  const [f, setF] = useState(() => fixo ? { ...fixo, valorTxt: String(fixo.valor).replace('.', ',') }
    : { descricao: '', valorTxt: '', cartao_id: (d.cartoes[0] || {}).id, tipo_pagamento: 'Recorrente', categoria_id: null, essencial: true, parcela_atual: 1, parcelas_total: null, lancado: false, verba: false });
  const set = (p) => setF({ ...f, ...p });
  const ligados = fixo ? d.devedores.filter((x) => x.fixo_id === fixo.id) : [];
  const [novoAmigo, setNovoAmigo] = useState({ pessoa_id: null, valorTxt: '' });
  const parcelado = f.tipo_pagamento.startsWith('Parcelado');

  const salvar = async () => {
    if (!f.descricao.trim()) return;
    const dados = { descricao: f.descricao.trim(), valor: num(f.valorTxt), cartao_id: f.cartao_id, tipo_pagamento: f.tipo_pagamento,
      categoria_id: f.categoria_id, essencial: f.essencial, lancado: f.lancado, verba: f.verba,
      parcela_atual: parcelado ? Number(f.parcela_atual) || 1 : null, parcelas_total: parcelado ? Number(f.parcelas_total) || null : null };
    if (novo) await inserir('fixos', dados); else await atualizar('fixos', fixo.id, dados);
    onFechar();
  };
  const addAmigo = async () => {
    if (!novoAmigo.pessoa_id || !num(novoAmigo.valorTxt)) return;
    await inserir('devedores', { pessoa_id: novoAmigo.pessoa_id, descricao: f.descricao, valor: num(novoAmigo.valorTxt), fixo_id: fixo.id,
      recorrencia: parcelado ? 'parcelado' : 'avulso', parcela_atual: parcelado ? Number(f.parcela_atual) || 1 : null, parcelas_total: parcelado ? Number(f.parcelas_total) || null : null });
    setNovoAmigo({ pessoa_id: null, valorTxt: '' });
  };
  const pes = Object.fromEntries(d.pessoas.map((p) => [p.id, p]));

  return html`<${Folha} titulo=${novo ? 'Novo lançamento fixo' : 'Editar fixo'} onFechar=${onFechar}>
    <label class="rotulo">Descrição<input class="entrada" placeholder="Ex.: Spotify, Notebook…" value=${f.descricao} onInput=${(e) => set({ descricao: e.target.value })} /></label>
    <div class="dois">
      <label class="rotulo">${f.verba ? 'Verba do mês' : parcelado ? 'Valor da parcela' : 'Valor'}<input class="entrada" inputmode="decimal" placeholder="R$ 0,00" value=${f.valorTxt} onInput=${(e) => set({ valorTxt: e.target.value })} /></label>
      <label class="rotulo">Cartão<select class="entrada" value=${f.cartao_id} onChange=${(e) => set({ cartao_id: e.target.value })}>
        ${d.cartoes.map((x) => html`<option value=${x.id}>${x.nome}</option>`)}</select></label>
    </div>
    <${Escolha} rotulo="Tipo de pagamento" valor=${f.tipo_pagamento} onEscolher=${(v) => set({ tipo_pagamento: v })} opcoes=${PAGTOS} />
    ${parcelado && html`<div class="dois">
      <label class="rotulo">Parcela atual<input class="entrada" inputmode="numeric" value=${f.parcela_atual || ''} onInput=${(e) => set({ parcela_atual: e.target.value })} /></label>
      <label class="rotulo">Total de parcelas<input class="entrada" inputmode="numeric" value=${f.parcelas_total || ''} onInput=${(e) => set({ parcelas_total: e.target.value })} /></label></div>`}
    <${Escolha} rotulo="Categoria" valor=${f.categoria_id} onEscolher=${(v) => set({ categoria_id: v })} opcoes=${d.categorias.map((x) => ({ valor: x.id, rotulo: x.nome }))} />
    <a href="#analise/categorias" style="font-size:13px;font-weight:600;margin-top:-6px">+ Cadastrar ou editar categorias</a>
    <${Escolha} rotulo="Tipo" valor=${f.essencial ? 'Essencial' : 'Não essencial'} onEscolher=${(v) => set({ essencial: v === 'Essencial' })} opcoes=${['Essencial', 'Não essencial']} />
    <div class="interruptor"><span>Verba do mês<br /><span class="muted">Ex.: Gasolina, Limpeza — você define um valor e vai abatendo a cada gasto</span></span>
      <${Interruptor} on=${f.verba} rotulo="Verba do mês" onClick=${() => set({ verba: !f.verba })} /></div>
    ${!f.verba && html`<div class="interruptor"><span>Já lançado na fatura deste mês</span><${Interruptor} on=${f.lancado} rotulo="Lançado" onClick=${() => set({ lancado: !f.lancado })} /></div>`}

    ${!novo && f.tipo_pagamento !== 'Parcelado terceiros' && !f.verba && html`<div class="card" style="padding:12px;gap:10px">
      <b style="font-size:14px">Dividida com outras pessoas</b>
      ${ligados.map((x) => html`<div style="display:flex;align-items:center;gap:8px">
        <span style="flex:1">${pes[x.pessoa_id] ? html`<${Tag} t=${pes[x.pessoa_id].nome} bg=${pes[x.pessoa_id].cor_bg} fg=${pes[x.pessoa_id].cor_fg} />` : '—'}</span>
        <${CampoValor} valor=${x.valor} onSalvar=${(v) => atualizar('devedores', x.id, { valor: v })} />
        <button class="btn sec" style="padding:6px 10px" aria-label="Remover pessoa" onClick=${() => remover('devedores', x.id)}>✕</button></div>`)}
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <select class="entrada" style="flex:1 1 140px" value=${novoAmigo.pessoa_id || ''} onChange=${(e) => setNovoAmigo({ ...novoAmigo, pessoa_id: e.target.value })}>
          <option value="">Pessoa…</option>${d.pessoas.map((p) => html`<option value=${p.id}>${p.nome}</option>`)}</select>
        <input class="entrada" style="flex:1 1 100px" inputmode="decimal" placeholder="Parte dela" value=${novoAmigo.valorTxt} onInput=${(e) => setNovoAmigo({ ...novoAmigo, valorTxt: e.target.value })} />
        <button class="btn claro" onClick=${addAmigo}>Adicionar</button>
      </div>
      <div style="display:flex;justify-content:space-between;background:var(--acento-claro);border-radius:10px;padding:10px 12px;font-size:14px;color:var(--acento-escuro)">
        <span>Sua parte</span><b>${brl(Math.max(0, num(f.valorTxt) - ligados.reduce((s, x) => s + Number(x.valor), 0)))}</b></div>
      <span class="muted">Cada pessoa entra em Devedores ligada a esta compra. Nas análises conta só a sua parte.</span>
    </div>`}
    <button class="btn" onClick=${salvar}>${novo ? 'Adicionar' : 'Salvar'}</button>
    ${!novo && html`<${BotaoExcluir} confirmar=${`Excluir “${fixo.descricao}” do Cartão fixo?`} onExcluir=${async () => { await remover('fixos', fixo.id); onFechar(); }} />`}
  <//>`;
}

// ======================= Fatura =======================
function Fatura({ d }) {
  const c = calcular(d);
  const [sel, setSel] = useState('todos');
  const [editando, setEditando] = useState(null);
  const cartao = Object.fromEntries(d.cartoes.map((x) => [x.id, x]));
  const doCartao = (id) => sel === 'todos' || id === sel;
  const faturas = d.orcamento.filter((o) => o.auto === 'fatura' && doCartao(o.cartao_id));
  const total = faturas.reduce((s, o) => s + c.valorOrc(o), 0);
  const fixosCart = d.fixos.filter((f) => doCartao(f.cartao_id));
  const lancados = fixosCart.reduce((s, f) => s + (f.verba ? c.usadoVerba(f) : f.lancado ? Number(f.valor) : 0), 0);
  const aLancar = fixosCart.reduce((s, f) => s + c.fixoALancar(f), 0);
  const compras = d.compras.filter((x) => doCartao(x.cartao_id) || (sel !== 'todos' && !x.cartao_id && false));
  const validas = compras.filter((x) => !x.estornada && x.modo !== 'ignorar');
  const porCat = {};
  validas.forEach((x) => { const k = x.categoria_id || 'sem'; porCat[k] = (porCat[k] || 0) + Number(x.valor); });
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const max = cats.length ? cats[0][1] : 1;

  return html`
    <div class="chips">${[['todos', 'Todos'], ...d.cartoes.map((x) => [x.id, x.nome])].map(([k, t]) =>
      html`<button class=${'chip' + (sel === k ? ' on' : '')} onClick=${() => setSel(k)}>${t}</button>`)}</div>
    <div class="grade">
      <section class="card">
        <span class="muted">Fatura atual · ${sel === 'todos' ? 'todos os cartões' : cartao[sel].nome}</span>
        <span style="font-size:30px;font-weight:700">${brl(total)}</span>
        <div class="mini">
          <div><span>Fixos lançados</span><b>${brl(lancados)}</b></div>
          <div><span>Compras do mês</span><b>${brl(Math.max(0, total - lancados))}</b></div>
          <div style="background:#FFF4ED"><span style="color:#9A3412">Fixo a lançar</span><b style="color:#9A3412">${brl(aLancar)}</b></div>
        </div>
        <span class="muted">O total vem do Orçamento: valor digitado ou soma das compras capturadas.</span>
      </section>
      <section class="card">
        <div class="linha-titulo"><h2>Onde foi o dinheiro</h2><b style="font-size:13px">${brl(validas.reduce((s, x) => s + Number(x.valor), 0))}</b></div>
        ${!cats.length && html`<span class="muted">Nenhuma compra capturada ainda.</span>`}
        ${cats.map(([k, v]) => { const ct = c.catPorId[k]; return html`<div style="display:flex;flex-direction:column;gap:5px">
          <div style="display:flex;justify-content:space-between;align-items:center">${ct ? html`<${TagCat} c=${ct} />` : html`<${Tag} t="A classificar" bg="#FEF3C7" fg="#92400E" />`}<b style="font-size:13px">${brl(v)}</b></div>
          <div class="barra"><div style=${{ width: (v / max) * 100 + '%' }}></div></div></div>`; })}
      </section>
      <section class="card" style="grid-column:1/-1">
        <h2>Compras capturadas</h2>
        ${!compras.length && html`<span class="muted">Quando o atalho do iPhone estiver ativo, as compras do C6 aparecem aqui sozinhas.</span>`}
        <div class="lista">${compras.map((x) => {
          const ct = c.catPorId[x.categoria_id], cart = cartao[x.cartao_id];
          const pend = x.modo === 'revisar' || !x.categoria_id;
          return html`<div class="item" key=${x.id} style=${{ background: pend ? '#FFFBEB' : undefined, margin: '0 -8px', padding: '10px 8px', borderRadius: '10px' }}>
            <div class="info" onClick=${() => setEditando(x.id)}>
              <span class="desc" style=${{ textDecoration: x.estornada ? 'line-through' : undefined }}>${x.estabelecimento}</span>
              <span class="tags">${cart ? html`<${Tag} t=${cart.nome} bg=${cart.cor_bg} fg=${cart.cor_fg} />` : x.final && html`<${Tag} t=${'final ' + x.final} />`}
                ${ct ? html`<${TagCat} c=${ct} />` : html`<${Tag} t="A classificar" bg="#FEF3C7" fg="#92400E" />`}
                <span class="muted">${new Date(x.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></span>
              ${pend && html`<span style="font-size:12px;color:#92400E;font-weight:500">Toque para revisar</span>`}
            </div>
            <span class="valor">${brl(x.valor)}</span>
          </div>`;
        })}</div>
      </section>
    </div>
    ${editando && html`<${EditarCompra} d=${d} compra=${d.compras.find((x) => x.id === editando)} onFechar=${() => setEditando(null)} />`}`;
}

function EditarCompra({ d, compra, onFechar }) {
  const [f, setF] = useState({ ...compra, parcelas: compra.parcelas || 2, lembrar: true, abaterVerba: null });
  const set = (p) => setF({ ...f, ...p });
  const verbas = d.fixos.filter((x) => x.verba);
  const salvar = async () => {
    if (f.lembrar && f.categoria_id && f.categoria_id !== compra.categoria_id) {
      const padrao = compra.estabelecimento.split(/\s+/).slice(0, 2).join(' ').toUpperCase();
      const ja = d.regras_categoria.find((r) => r.padrao === padrao);
      if (ja) await atualizar('regras_categoria', ja.id, { categoria_id: f.categoria_id });
      else await inserir('regras_categoria', { padrao, categoria_id: f.categoria_id });
    }
    await processarCompra(compra, { categoria_id: f.categoria_id, modo: f.modo, parcelas: f.parcelas, pessoa_id: f.pessoa_id,
      estornada: f.estornada, cartao_id: f.cartao_id, abaterVerba: f.abaterVerba });
    if (f.modo === 'dividida') aviso('Agora abra o item no Cartão fixo (ou crie um) e adicione as pessoas em “Dividida com outras pessoas”.');
    onFechar();
  };

  return html`<${Folha} titulo=${compra.estabelecimento + ' · ' + brl(compra.valor)} onFechar=${onFechar}>
    ${compra.texto_original && html`<span class="muted" style="background:var(--bg);padding:10px;border-radius:10px">${compra.texto_original}</span>`}
    <label class="rotulo">Cartão<select class="entrada" value=${f.cartao_id || ''} onChange=${(e) => set({ cartao_id: e.target.value || null })}>
      <option value="">—</option>${d.cartoes.map((x) => html`<option value=${x.id}>${x.nome}</option>`)}</select></label>
    <${Escolha} rotulo="Categoria" valor=${f.categoria_id} onEscolher=${(v) => set({ categoria_id: v })} opcoes=${d.categorias.map((x) => ({ valor: x.id, rotulo: x.nome }))} />
    <div class="interruptor"><span>Lembrar para este estabelecimento</span><${Interruptor} on=${f.lembrar} rotulo="Lembrar categoria" onClick=${() => set({ lembrar: !f.lembrar })} /></div>
    <${Escolha} rotulo="Como lançar" valor=${f.modo} onEscolher=${(v) => set({ modo: v })} opcoes=${[
      { valor: 'a_vista', rotulo: 'À vista' }, { valor: 'parcelado', rotulo: 'Parcelado' }, { valor: 'terceiro', rotulo: 'É de outra pessoa' },
      { valor: 'dividida', rotulo: 'Dividida' }, { valor: 'ignorar', rotulo: 'Não lançar' }]} />
    ${(f.modo === 'parcelado' || f.modo === 'terceiro') && html`<label class="rotulo">Em quantas vezes<input class="entrada" inputmode="numeric" value=${f.parcelas} onInput=${(e) => set({ parcelas: e.target.value })} /></label>`}
    ${f.modo === 'terceiro' && html`<${Escolha} rotulo="De quem é" valor=${f.pessoa_id} onEscolher=${(v) => set({ pessoa_id: v })} opcoes=${d.pessoas.map((p) => ({ valor: p.id, rotulo: p.nome }))} />`}
    ${verbas.length > 0 && f.modo === 'a_vista' && html`<${Escolha} rotulo="Abater de uma verba? (ex.: posto de gasolina)" valor=${f.abaterVerba}
      onEscolher=${(v) => set({ abaterVerba: f.abaterVerba === v ? null : v })} opcoes=${verbas.map((x) => ({ valor: x.id, rotulo: x.descricao }))} />`}
    <div class="interruptor"><span>Estornada / cancelada</span><${Interruptor} on=${f.estornada} rotulo="Estornada" onClick=${() => set({ estornada: !f.estornada })} /></div>
    <button class="btn" onClick=${salvar}>Salvar</button>
    <${BotaoExcluir} confirmar="Excluir esta compra capturada?" onExcluir=${async () => { await remover('compras', compra.id); onFechar(); }} />
  <//>`;
}
