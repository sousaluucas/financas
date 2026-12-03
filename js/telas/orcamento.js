import { html, useState, brl, num, Tag, NOMES_MES } from '../lib.js';
import { calcular } from '../calc.js';
import { PerguntaSaldo } from './saldo.js';
import { atualizar, inserir, remover } from '../dados.js';
import { Check, CampoValor, Folha, Escolha, Interruptor, TagTipo, TagCat, BotaoExcluir } from '../componentes.js';

const TIPOS = ['Essencial', 'Não essencial', 'Investimento', 'Cartão'];

// "vence dia X": vermelho se atrasada, amarelo se vence em até 3 dias (só no mês corrente)
export function situacaoVenc(o, d) {
  const hoje = new Date();
  const corrente = d.mes.ano === hoje.getFullYear() && d.mes.mes === hoje.getMonth() + 1;
  if (!o.dia_vencimento || o.pago || !corrente) return 'ok';
  const falta = o.dia_vencimento - hoje.getDate();
  return falta < 0 ? 'atrasada' : falta <= 3 ? 'perto' : 'ok';
}
const TagVenc = ({ o, d }) => {
  const s = situacaoVenc(o, d);
  const [bg, fg, t] = s === 'atrasada' ? ['#FEE2E2', '#991B1B', 'atrasada · dia ' + o.dia_vencimento] : s === 'perto' ? ['#FEF3C7', '#92400E', 'vence dia ' + o.dia_vencimento] : ['#F1F5F9', '#475569', 'vence dia ' + o.dia_vencimento];
  return html`<${Tag} t=${t} bg=${bg} fg=${fg} />`;
};

export function Orcamento({ d }) {
  const c = calcular(d);
  const [editando, setEditando] = useState(null); // id | 'nova' | null
  const [pergunta, setPergunta] = useState(null);
  const setOrdem = () => {};

  // agrupa por categoria: Cartão primeiro, depois as de maior total a pagar; dentro do grupo, maior valor a pagar primeiro
  const grupos = {};
  d.orcamento.forEach((o) => { const k = o.categoria_id || 'sem'; (grupos[k] = grupos[k] || []).push(o); });
  const listaGrupos = Object.entries(grupos).map(([k, itens]) => {
    const cat = c.catPorId[k];
    // ordem fixa: pelo valor da conta (não pelo que falta pagar), para nada mudar de lugar quando você marca como paga
    return { k, cat, itens: itens.sort((a, b) => Number(b.valor) - Number(a.valor) || a.descricao.localeCompare(b.descricao)),
      total: itens.reduce((s, o) => s + c.aPagarOrc(o), 0), peso: itens.reduce((s, o) => s + Number(o.valor), 0), cartao: cat ? cat.nome === 'Cartão' : false };
  }).sort((a, b) => (b.cartao - a.cartao) || b.peso - a.peso || ((a.cat || {}).nome || '').localeCompare((b.cat || {}).nome || ''));

  const saldo = c.disponivel;
  const inv = d.orcamento.find((o) => o.tipo === 'Investimento' && !o.pago && Number(o.valor) > 0);
  const sugerido = inv ? Math.max(0, Number(inv.valor) + saldo) : 0;
  const pagas = d.orcamento.filter((o) => o.pago).length;

  return html`
    <div class="topo">
      <div><span class="sub">Contas de ${NOMES_MES[d.mes.mes - 1]}</span><h1>Orçamento</h1></div>
      <div style="display:flex;gap:8px"><a class="btn sec" href="#analise/categorias">Categorias</a>
      <button class="btn" onClick=${() => setEditando('nova')}>+ Nova</button></div>
    </div>
    <div class="grade alinhada">
      <section class="card" style="grid-column:1/-1">
        <div class="mini">
          <div><span>Falta pagar · ${pagas}/${d.orcamento.length} pagas</span><b>${brl(c.contasAPagar)}</b></div>
          <div><span>Saldo do mês</span><b style=${{ color: saldo < -0.004 ? 'var(--vermelho)' : 'var(--verde)' }}>${brl(saldo)}</b></div>
        </div>
        <div class="mini">
          ${d.saldos.map((s) => html`<div style="background:var(--acento-claro)"><span style="color:var(--acento-escuro)">${s.nome}</span>
            <${CampoValor} valor=${s.valor} cor="#1E1B4B" onSalvar=${(v) => atualizar('saldos', s.id, { valor: v })} /></div>`)}
        </div>
        ${saldo < -0.004 && inv && html`<div class="alerta ruim">
          <span>O mês fecha negativo. Investindo ${brl(sugerido)} em vez de ${brl(inv.valor)}, o saldo fica em R$ 0,00.</span>
          <button class="btn perigo-cheio" onClick=${() => atualizar('orcamento', inv.id, { valor: Math.round(sugerido * 100) / 100 })}>Ajustar investimento para ${brl(sugerido)}</button>
        </div>`}
        <span class="muted">Pagou uma conta? Marque aqui e atualize o saldo da conta acima. Toque no valor para editar.</span>
      </section>

      ${listaGrupos.map((g) => html`<section class="card" key=${g.k}>
        <div class="linha-titulo">${g.cat ? html`<${Tag} t=${g.cat.nome} bg=${g.cat.cor_bg} fg=${g.cat.cor_fg} />` : html`<${Tag} t="Sem categoria" />`}
          <span class="muted">a pagar <b style="color:var(--tinta);font-size:14px">${brl(g.total)}</b></span></div>
        <div class="lista">
          ${g.itens.map((o) => {
            const v = c.valorOrc(o);
            return html`<div class="item" key=${o.id}>
              <div class="info" onClick=${() => setEditando(o.id)}>
                <span class="desc">${o.descricao}</span>
                <span class="tags">${o.tipo !== 'Cartão' && (!g.cat || g.cat.nome !== o.tipo) && html`<${TagTipo} t=${o.tipo} />`}
                  ${o.dia_vencimento && html`<${TagVenc} o=${o} d=${d} />`}</span>
              </div>
              <${CampoValor} valor=${o.pago ? 0 : v} desabilitado=${o.pago || o.auto === 'fixo'} cor=${o.pago ? 'var(--apagado)' : undefined}
                onSalvar=${(n) => atualizar('orcamento', o.id, o.auto === 'fatura' ? { valor: n, valor_manual: true } : { valor: n })} />
              <${Check} on=${o.pago} rotulo="Marcar como paga" onClick=${() => {
                atualizar('orcamento', o.id, { pago: !o.pago });
                if (v > 0) setPergunta(o.pago
                  ? { titulo: 'Conta desmarcada', descricao: `Você desmarcou “${o.descricao}”. Quer devolver o valor ao saldo de alguma conta?`, valor: v, sinal: 1 }
                  : { titulo: 'Conta paga', descricao: `Você marcou “${o.descricao}” como paga. Quer descontar do saldo?`, valor: v, sinal: -1 });
              }} />
            </div>`;
          })}
        </div>
      </section>`)}
    </div>
    ${pergunta && !d.mes.fechado && html`<${PerguntaSaldo} d=${d} pergunta=${pergunta} onFechar=${() => setPergunta(null)} />`}
    ${editando && html`<${EditarConta} d=${d} c=${c} conta=${editando === 'nova' ? null : d.orcamento.find((o) => o.id === editando)} onFechar=${() => { setEditando(null); setOrdem(null); }} />`}`;
}

function EditarConta({ d, c, conta, onFechar }) {
  const nova = !conta;
  const [f, setF] = useState(() => conta ? { ...conta, valorTxt: String(conta.valor).replace('.', ',') }
    : { descricao: '', valorTxt: '', categoria_id: null, tipo: 'Essencial', repete: false, dia_vencimento: null });
  const set = (p) => setF({ ...f, ...p });
  const cats = d.categorias;

  const salvar = async () => {
    if (!f.descricao.trim()) return;
    const dia = parseInt(f.dia_vencimento, 10);
    const dados = { descricao: f.descricao.trim(), categoria_id: f.categoria_id, tipo: f.tipo, repete: f.repete, dia_vencimento: dia >= 1 && dia <= 31 ? dia : null };
    if (f.auto !== 'fixo') dados.valor = num(f.valorTxt);
    if (f.auto === 'fatura') dados.valor_manual = f.valor_manual;
    if (nova) await inserir('orcamento', dados); else await atualizar('orcamento', conta.id, dados);
    onFechar();
  };

  return html`<${Folha} titulo=${nova ? 'Nova conta' : 'Editar conta'} onFechar=${onFechar}>
    <label class="rotulo">Descrição<input class="entrada" value=${f.descricao} placeholder="Ex.: IPTU, Dentista…" onInput=${(e) => set({ descricao: e.target.value })} /></label>
    ${f.auto === 'fixo' ? html`<span class="muted">O valor desta linha é a soma do que ainda falta lançar no Cartão fixo (${brl(c.totalFixoALancar)}).</span>`
      : html`<label class="rotulo">Valor<input class="entrada" inputmode="decimal" placeholder="R$ 0,00" value=${f.valorTxt} onInput=${(e) => set({ valorTxt: e.target.value })} /></label>`}
    ${f.auto === 'fatura' && html`<div class="interruptor"><span>Usar o valor que eu digitei<br /><span class="muted">${f.valor_manual ? 'Desligue para usar a soma das compras capturadas' : 'Agora: soma das compras capturadas (' + brl(c.comprasDoCartao(f.cartao_id)) + ')'}</span></span>
      <${Interruptor} on=${f.valor_manual} rotulo="Usar valor digitado" onClick=${() => set({ valor_manual: !f.valor_manual })} /></div>`}
    <label class="rotulo">Dia do vencimento (opcional)<input class="entrada" inputmode="numeric" placeholder="Ex.: 10" value=${f.dia_vencimento || ''} onInput=${(e) => set({ dia_vencimento: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></label>
    <${Escolha} rotulo="Categoria" valor=${f.categoria_id} onEscolher=${(v) => {
      const cat = cats.find((x) => x.id === v); set({ categoria_id: v, tipo: cat && nova ? cat.tipo_padrao : f.tipo });
    }} opcoes=${cats.map((x) => ({ valor: x.id, rotulo: x.nome }))} />
    <a href="#analise/categorias" style="font-size:13px;font-weight:600;margin-top:-6px">+ Cadastrar ou editar categorias</a>
    <${Escolha} rotulo="Tipo" valor=${f.tipo} onEscolher=${(v) => set({ tipo: v })} opcoes=${TIPOS} />
    <div class="interruptor"><span>Repete todo mês<br /><span class="muted">${f.repete ? 'Passa para o próximo mês na virada' : 'Só neste mês; não vai para a virada'}</span></span>
      <${Interruptor} on=${f.repete} rotulo="Repete todo mês" onClick=${() => set({ repete: !f.repete })} /></div>
    <button class="btn" onClick=${salvar}>${nova ? 'Adicionar ao mês' : 'Salvar'}</button>
    ${!nova && !conta.auto && html`<${BotaoExcluir} confirmar=${`Excluir “${conta.descricao}”? Ela sai deste mês e não vai para os próximos.`}
      onExcluir=${async () => { await remover('orcamento', conta.id); onFechar(); }} />`}
  <//>`;
}
