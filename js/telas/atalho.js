import { html, useState, useEffect, sb } from '../lib.js';
import { carregar } from '../dados.js';
import { Cartoes } from './cartoes.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../../config.js';

const Copiar = ({ rotulo, valor }) => {
  const [ok, setOk] = useState(false);
  return html`<div class="rotulo">${rotulo}
    <div style="display:flex;gap:8px"><input class="entrada" readOnly value=${valor} style="font-size:13px;flex:1;min-width:0" onFocus=${(e) => e.target.select()} />
    <button class="btn claro" onClick=${async () => { try { await navigator.clipboard.writeText(valor); setOk(true); setTimeout(() => setOk(false), 1500); } catch (e) {} }}>${ok ? 'Copiado' : 'Copiar'}</button></div></div>`;
};

export function Atalho({ d }) {
  const url = SUPABASE_URL + '/rest/v1/rpc/registrar_compra';
  return html`
    <div class="topo"><div><a href="#inicio" class="sub" style="font-weight:600;color:var(--acento)">← Início</a><h1>Ajustes</h1></div></div>
    <div class="grade">
      <section class="card">
        <h2>Dados para o atalho</h2>
        <span class="muted">Copie cada um quando o passo a passo pedir. O código da casa é secreto: não compartilhe com ninguém além da Patrícia.</span>
        <${Copiar} rotulo="Endereço (URL)" valor=${url} />
        <${Copiar} rotulo="Chave (apikey)" valor=${SUPABASE_KEY} />
        <${Copiar} rotulo="Código da casa (p_token)" valor=${d.casa.token_atalho} />
      </section>
      <${Cartoes} d=${d} />
      <${Pix} d=${d} />
      <${Convites} d=${d} />
    </div>`;
}

function Convites({ d }) {
  const [email, setEmail] = useState('');
  const [lista, setLista] = useState([]);
  const [msg, setMsg] = useState(null);
  const recarregar = async () => { const { data } = await sb.from('convites').select('*').order('criado_em'); setLista(data || []); };
  useEffect(() => { recarregar(); }, []);
  const convidar = async () => {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) { setMsg('Digite um e-mail válido.'); return; }
    const { error } = await sb.from('convites').insert({ casa_id: d.casa.id, email: e });
    if (error) { setMsg(/duplicate/i.test(error.message) ? 'Esse e-mail já foi convidado.' : 'Não deu certo: ' + error.message); return; }
    setEmail(''); setMsg('Convite criado! Agora a pessoa abre o app, toca em "Criar conta" com esse e-mail e já entra vendo os dados da casa.');
    recarregar();
  };
  return html`<section class="card">
    <h2>Pessoas da casa</h2>
    <span class="muted">Convide quem vai usar o app com você. A pessoa precisa criar a conta com exatamente este e-mail.</span>
    <div style="display:flex;gap:8px"><input class="entrada" type="email" placeholder="email@exemplo.com" style="flex:1;min-width:0" value=${email} onInput=${(e) => setEmail(e.target.value)} />
      <button class="btn" onClick=${convidar}>Convidar</button></div>
    ${msg && html`<span class="muted" style="background:var(--bg);padding:10px;border-radius:10px;color:var(--tinta)">${msg}</span>`}
    ${lista.length > 0 && html`<div class="lista">${lista.map((c) => html`<div class="item"><div class="info" style="cursor:default"><span class="desc">${c.email}</span><span class="muted">convite pendente</span></div>
      <button class="btn sec" style="padding:6px 10px" onClick=${async () => { await sb.from('convites').delete().eq('casa_id', c.casa_id).eq('email', c.email); recarregar(); }}>Cancelar</button></div>`)}</div>`}
  </section>`;
}

function Pix({ d }) {
  const [v, setV] = useState(d.casa.pix || '');
  const [ok, setOk] = useState(null);
  const salvar = async () => {
    const { error } = await sb.from('casas').update({ pix: v.trim() || null }).eq('id', d.casa.id);
    setOk(error ? 'Não salvou: ' + error.message : 'Salvo.');
    if (!error) carregar(d.mes.id);
  };
  return html`<section class="card">
    <h2>Chave Pix para cobranças</h2>
    <span class="muted">Aparece no fim das mensagens de cobrança dos devedores. Fica guardada só no banco, não no código do app.</span>
    <div style="display:flex;gap:8px"><input class="entrada" style="flex:1;min-width:0" placeholder="CPF, e-mail, celular ou chave aleatória" value=${v} onInput=${(e) => setV(e.target.value)} />
      <button class="btn" onClick=${salvar}>Salvar</button></div>
    ${ok && html`<span class="muted">${ok}</span>`}
  </section>`;
}
