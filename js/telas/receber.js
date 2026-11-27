import { html, useState, brl, num, Tag, CORES, NOMES_MES } from '../lib.js';
import { calcular } from '../calc.js';
import { atualizar, inserir, remover } from '../dados.js';
import { Check, CampoValor, Folha, Escolha, Interruptor, BotaoExcluir } from '../componentes.js';

export function Receber({ d }) {
  const c = calcular(d);
  const [editando, setEditando] = useState(null);
  const [ganho, setGanho] = useState(null);
  const pes = Object.fromEntries(d.pessoas.map((p) => [p.id, p]));
  const devs = [...d.devedores].sort((a, b) => (a.pago - b.pago) || ((pes[a.pessoa_id] || {}).nome || '').localeCompare((pes[b.pessoa_id] || {}).nome || ''));
  const rec = (x) => x.recorrencia === 'mensal' ? 'mensal' : x.recorrencia === 'parcelado' ? `${x.parcela_atual || 1}/${x.parcelas_total || '?'}` + (x.fixo_id ? ' · dividida' : '') : 'avulso';

  return html`
    <div class="topo"><div><span class="sub">Entradas de ${NOMES_MES[d.mes.mes - 1]}</span><h1>Receber</h1></div></div>
    <div class="grade">
      <section class="card">
        <div class="linha-titulo"><h2>Ganhos</h2><span class="muted">a receber ${brl(c.ganhosAReceber + c.devedoresAReceber)}</span></div>
        <div class="lista">
          ${[...d.ganhos].sort((a, b) => a.ordem - b.ordem).map((g) => html`<div class="item" key=${g.id}>
            <div class="info" onClick=${() => setGanho(g.id)}><span class="desc">${g.descricao}</span></div>
            <${CampoValor} valor=${g.valor} cor=${g.recebido ? 'var(--apagado)' : undefined} onSalvar=${(v) => atualizar('ganhos', g.id, { valor: v })} />
            <${Check} on=${g.recebido} rotulo="Marcar como recebido" onClick=${() => atualizar('ganhos', g.id, { recebido: !g.recebido })} />
          </div>`)}
          <div class="item"><div class="info"><span class="desc">Devedores</span><span class="muted" style="color:var(--acento)">soma automática da lista abaixo</span></div>
            <span class="valor">${brl(c.devedoresAReceber)}</span><span style="width:26px"></span></div>
        </div>
        <span class="muted">Toque no nome de um ganho para renomear ou excluir.</span>
        <button class="btn claro" onClick=${() => setGanho('novo')}>+ Ganho</button>
      </section>

      <section class="card">
        <h2>Saldo em conta</h2>
        ${d.saldos.map((s) => html`<div class="item"><div class="info"><span class="desc">${s.nome}</span></div>
          <${CampoValor} valor=${s.valor} onSalvar=${(v) => atualizar('saldos', s.id, { valor: v })} /></div>`)}
        <span class="muted">Você atualiza o saldo à mão. Também dá para editar no topo do Orçamento.</span>
      </section>

      <section class="card" style="grid-column:1/-1">
        <div class="linha-titulo"><h2>Devedores <span class="muted">· falta ${brl(c.devedoresAReceber)}</span></h2>
          <button class="btn claro" style="padding:8px 12px" onClick=${() => setEditando('novo')}>+ Novo</button></div>
        <div class="lista">
          ${devs.map((x) => { const p = pes[x.pessoa_id]; return html`<div class="item" key=${x.id}>
            <div class="info" onClick=${() => setEditando(x.id)} style="flex-direction:row;align-items:center;gap:10px">
              ${p ? html`<${Tag} t=${p.nome} bg=${p.cor_bg} fg=${p.cor_fg} />` : html`<${Tag} t="Sem pessoa" />`}
              <span class="muted" style="flex:1">${x.descricao} · ${rec(x)}</span>
            </div>
            <span class="valor" style=${{ color: x.pago ? 'var(--apagado)' : undefined }}>${brl(x.pago ? 0 : x.valor)}</span>
            <${Check} on=${x.pago} rotulo="Marcar como pago" onClick=${() => atualizar('devedores', x.id, { pago: !x.pago })} />
          </div>`; })}
        </div>
      </section>
    </div>
    ${ganho && html`<${EditarGanho} d=${d} g=${ganho === 'novo' ? null : d.ganhos.find((x) => x.id === ganho)} onFechar=${() => setGanho(null)} />`}
    ${editando && html`<${EditarDevedor} d=${d} dev=${editando === 'novo' ? null : d.devedores.find((x) => x.id === editando)} onFechar=${() => setEditando(null)} />`}`;
}

export function EditarDevedor({ d, dev, onFechar, padrao = {} }) {
  const novo = !dev;
  const [f, setF] = useState(() => dev ? { ...dev, valorTxt: String(dev.valor).replace('.', ',') }
    : { pessoa_id: null, descricao: '', valorTxt: '', recorrencia: 'avulso', parcela_atual: 1, parcelas_total: null, pago: false, ...padrao });
  const [novaPessoa, setNovaPessoa] = useState('');
  const set = (p) => setF({ ...f, ...p });

  const salvar = async () => {
    let pessoa_id = f.pessoa_id;
    if (novaPessoa.trim()) {
      const cor = CORES[d.pessoas.length % CORES.length];
      const p = await inserir('pessoas', { nome: novaPessoa.trim(), cor_bg: cor[1], cor_fg: cor[2] });
      pessoa_id = p && p.id;
    }
    if (!pessoa_id || !f.descricao.trim()) return;
    const dados = { pessoa_id, descricao: f.descricao.trim(), valor: num(f.valorTxt), recorrencia: f.recorrencia, pago: f.pago,
      parcela_atual: f.recorrencia === 'parcelado' ? Number(f.parcela_atual) || 1 : null,
      parcelas_total: f.recorrencia === 'parcelado' ? Number(f.parcelas_total) || null : null };
    if (f.fixo_id) dados.fixo_id = f.fixo_id;
    if (novo) await inserir('devedores', dados); else await atualizar('devedores', dev.id, dados);
    onFechar();
  };
  const txt = { mensal: 'Na virada, volta como “não pago”.', parcelado: 'Na virada, avança a parcela e volta como “não pago”.', avulso: 'Na virada, continua como está (em aberto ou pago).' };

  return html`<${Folha} titulo=${novo ? 'Novo devedor' : 'Editar devedor'} onFechar=${onFechar}>
    <${Escolha} rotulo="Pessoa" valor=${novaPessoa ? null : f.pessoa_id} onEscolher=${(v) => { setNovaPessoa(''); set({ pessoa_id: v }); }}
      opcoes=${d.pessoas.map((p) => ({ valor: p.id, rotulo: p.nome }))} />
    <label class="rotulo">Ou uma pessoa nova<input class="entrada" placeholder="Nome" value=${novaPessoa} onInput=${(e) => setNovaPessoa(e.target.value)} /></label>
    <label class="rotulo">Descrição<input class="entrada" placeholder="O que a pessoa comprou" value=${f.descricao} onInput=${(e) => set({ descricao: e.target.value })} /></label>
    <label class="rotulo">Valor${f.recorrencia === 'parcelado' ? ' da parcela' : ''}<input class="entrada" inputmode="decimal" placeholder="R$ 0,00" value=${f.valorTxt} onInput=${(e) => set({ valorTxt: e.target.value })} /></label>
    <${Escolha} rotulo="Recorrência" valor=${f.recorrencia} onEscolher=${(v) => set({ recorrencia: v })}
      opcoes=${[{ valor: 'mensal', rotulo: 'Mensal' }, { valor: 'parcelado', rotulo: 'Parcelado' }, { valor: 'avulso', rotulo: 'Avulso' }]} />
    <span class="muted">${txt[f.recorrencia]}</span>
    ${f.recorrencia === 'parcelado' && html`<div class="dois">
      <label class="rotulo">Parcela atual<input class="entrada" inputmode="numeric" value=${f.parcela_atual || ''} onInput=${(e) => set({ parcela_atual: e.target.value })} /></label>
      <label class="rotulo">Total de parcelas<input class="entrada" inputmode="numeric" value=${f.parcelas_total || ''} onInput=${(e) => set({ parcelas_total: e.target.value })} /></label></div>`}
    <div class="interruptor"><span>Já me pagou este mês</span><${Interruptor} on=${f.pago} rotulo="Já pagou" onClick=${() => set({ pago: !f.pago })} /></div>
    <button class="btn" onClick=${salvar}>${novo ? 'Adicionar' : 'Salvar'}</button>
    ${!novo && html`<${BotaoExcluir} confirmar="Excluir este lançamento? Os outros lançamentos da mesma pessoa continuam."
      onExcluir=${async () => { await remover('devedores', dev.id); onFechar(); }} />`}
  <//>`;
}

function EditarGanho({ d, g, onFechar }) {
  const novo = !g;
  const [desc, setDesc] = useState(g ? g.descricao : '');
  const [valor, setValor] = useState(g ? String(g.valor).replace('.', ',') : '');
  const salvar = async () => {
    if (!desc.trim()) return;
    if (novo) await inserir('ganhos', { descricao: desc.trim(), valor: num(valor), ordem: d.ganhos.length });
    else await atualizar('ganhos', g.id, { descricao: desc.trim(), valor: num(valor) });
    onFechar();
  };
  return html`<${Folha} titulo=${novo ? 'Novo ganho' : 'Editar ganho'} onFechar=${onFechar}>
    <label class="rotulo">Descrição<input class="entrada" placeholder="Ex.: 13º salário, Freela" value=${desc} onInput=${(e) => setDesc(e.target.value)} /></label>
    <label class="rotulo">Valor<input class="entrada" inputmode="decimal" placeholder="R$ 0,00" value=${valor} onInput=${(e) => setValor(e.target.value)} /></label>
    <button class="btn" onClick=${salvar}>${novo ? 'Adicionar' : 'Salvar'}</button>
    ${!novo && html`<${BotaoExcluir} confirmar=${`Excluir o ganho “${g.descricao}”? Ele sai deste mês e dos próximos.`}
      onExcluir=${async () => { await remover('ganhos', g.id); onFechar(); }} />`}
  <//>`;
}
