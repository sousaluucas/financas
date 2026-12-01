// Cadastro de cartões de crédito (tela Ajustes)
import { html, useState, Tag, CORES } from '../lib.js';
import { inserir, atualizar, remover } from '../dados.js';
import { Folha, SeletorCor, indiceCor, BotaoExcluir } from '../componentes.js';

export function Cartoes({ d }) {
  const [editando, setEditando] = useState(null);
  return html`<section class="card">
    <div class="linha-titulo"><h2>Cartões de crédito</h2><button class="btn claro" style="padding:8px 12px" onClick=${() => setEditando('novo')}>+ Novo cartão</button></div>
    <span class="muted">Os finais servem para o atalho do iPhone saber de qual cartão é cada compra. Inclua o final do cartão virtual, se usar.</span>
    <div class="lista">${d.cartoes.map((c) => html`<div class="item">
      <div class="info" onClick=${() => setEditando(c.id)} style="flex-direction:row;align-items:center;gap:10px">
        <${Tag} t=${c.nome} bg=${c.cor_bg} fg=${c.cor_fg} />
        <span class="muted">${c.finais && c.finais.length ? 'finais ' + c.finais.join(', ') : 'sem final cadastrado'}</span>
      </div></div>`)}</div>
    ${editando && html`<${EditarCartao} d=${d} cartao=${editando === 'novo' ? null : d.cartoes.find((x) => x.id === editando)} onFechar=${() => setEditando(null)} />`}
  </section>`;
}

function EditarCartao({ d, cartao, onFechar }) {
  const novo = !cartao;
  const [nome, setNome] = useState(cartao ? cartao.nome : '');
  const [finais, setFinais] = useState(cartao ? (cartao.finais || []).join(', ') : '');
  const [cor, setCor] = useState(cartao ? indiceCor(cartao.cor_bg) : 14);
  const [fatura, setFatura] = useState(true);
  const emUso = cartao ? d.fixos.filter((f) => f.cartao_id === cartao.id).length + d.compras.filter((x) => x.cartao_id === cartao.id).length : 0;

  const salvar = async () => {
    if (!nome.trim()) return;
    const dados = { nome: nome.trim(), finais: finais.split(/[^\d]+/).filter((x) => x.length === 4), cor_bg: CORES[cor][1], cor_fg: CORES[cor][2] };
    if (novo) {
      const c = await inserir('cartoes', { ...dados, ordem: d.cartoes.length + 1 });
      // cria a linha da fatura no Orçamento do mês aberto
      const catCartao = d.categorias.find((x) => x.nome === 'Cartão');
      if (c && fatura) await inserir('orcamento', { descricao: 'Cartão ' + dados.nome, categoria_id: catCartao ? catCartao.id : null, tipo: 'Cartão', valor: 0, auto: 'fatura', cartao_id: c.id });
    } else await atualizar('cartoes', cartao.id, dados);
    onFechar();
  };

  return html`<${Folha} titulo=${novo ? 'Novo cartão' : 'Editar cartão'} onFechar=${onFechar}>
    <label class="rotulo">Nome<input class="entrada" placeholder="Ex.: Nubank Paty" value=${nome} onInput=${(e) => setNome(e.target.value)} /></label>
    <label class="rotulo">Finais do cartão (4 números; separe por vírgula)<input class="entrada" inputmode="numeric" placeholder="Ex.: 1234, 5678" value=${finais} onInput=${(e) => setFinais(e.target.value)} /></label>
    <${SeletorCor} valor=${cor} onEscolher=${setCor} />
    <span class="muted">Prévia: <${Tag} t=${nome.trim() || 'Cartão'} bg=${CORES[cor][1]} fg=${CORES[cor][2]} /></span>
    ${novo && html`<div class="interruptor"><span>Criar a linha da fatura no Orçamento<br /><span class="muted">Aparece em Orçamento › Cartão para você acompanhar a fatura</span></span>
      <button class=${'sw' + (fatura ? ' on' : '')} role="switch" aria-checked=${fatura} aria-label="Criar linha da fatura" onClick=${() => setFatura(!fatura)}></button></div>`}
    <button class="btn" onClick=${salvar}>${novo ? 'Adicionar cartão' : 'Salvar'}</button>
    ${!novo && (emUso === 0 ? html`<${BotaoExcluir} confirmar=${`Excluir o cartão “${cartao.nome}”?`} onExcluir=${async () => { await remover('cartoes', cartao.id); onFechar(); }} />`
      : html`<span class="muted">Este cartão tem ${emUso} lançamentos neste mês, por isso não pode ser excluído agora.</span>`)}
  <//>`;
}
