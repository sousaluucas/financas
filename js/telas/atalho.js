import { html, useState } from '../lib.js';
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
    <div class="topo"><div><a href="#inicio" class="sub" style="font-weight:600;color:var(--acento)">← Início</a><h1>Atalho do iPhone</h1></div></div>
    <div class="grade">
      <section class="card">
        <h2>Dados para o atalho</h2>
        <span class="muted">Copie cada um quando o passo a passo pedir. O código da casa é secreto: não compartilhe com ninguém além da Patrícia.</span>
        <${Copiar} rotulo="Endereço (URL)" valor=${url} />
        <${Copiar} rotulo="Chave (apikey)" valor=${SUPABASE_KEY} />
        <${Copiar} rotulo="Código da casa (p_token)" valor=${d.casa.token_atalho} />
      </section>
    </div>`;
}
