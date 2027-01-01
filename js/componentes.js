import { html, useState, useEffect, brl, num, Tag, TIPO_COR, CORES } from './lib.js';

export const Check = ({ on, onClick, rotulo }) =>
  html`<button class=${'check' + (on ? ' on' : '')} aria-label=${rotulo} aria-pressed=${on} onClick=${onClick}>${on ? '✓' : ''}</button>`;

export const Interruptor = ({ on, onClick, rotulo }) =>
  html`<button class=${'sw' + (on ? ' on' : '')} role="switch" aria-checked=${on} aria-label=${rotulo} onClick=${onClick}></button>`;

// Campo de valor editável na própria lista: salva ao sair do campo ou apertar Enter
export function CampoValor({ valor, onSalvar, desabilitado, cor }) {
  const [txt, setTxt] = useState(null);
  const mostrar = txt !== null ? txt : brl(valor);
  const salvar = () => {
    if (txt === null) return;
    const n = num(txt);
    setTxt(null);
    if (n !== Number(valor)) onSalvar(n);
  };
  return html`<input class="campo-valor" inputmode="decimal" aria-label="Valor" value=${mostrar} readOnly=${desabilitado}
    style=${{ color: cor, background: desabilitado ? 'transparent' : undefined }}
    onFocus=${(e) => { if (!desabilitado) { setTxt(String(Number(valor).toFixed(2)).replace('.', ',')); setTimeout(() => e.target.select(), 0); } }}
    onInput=${(e) => setTxt(e.target.value)} onBlur=${salvar} onKeyDown=${(e) => e.key === 'Enter' && e.target.blur()} />`;
}

export function Folha({ titulo, onFechar, children }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onFechar();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, []);
  return html`<div class="veu" onClick=${(e) => e.target === e.currentTarget && onFechar()}>
    <div class="folha" role="dialog" aria-modal="true" aria-label=${titulo}>
      <div class="puxador"></div>
      <div class="linha-titulo"><h2 style="font-size:18px;margin:0">${titulo}</h2><button class="btn sec" style="padding:8px 12px" onClick=${onFechar}>Fechar</button></div>
      ${children}
    </div>
  </div>`;
}

export const Escolha = ({ opcoes, valor, onEscolher, rotulo }) => html`<div class="rotulo">${rotulo}
  <div class="chips">${opcoes.map((o) => {
    const v = typeof o === 'string' ? o : o.valor, t = typeof o === 'string' ? o : o.rotulo;
    return html`<button type="button" class=${'chip' + (valor === v ? ' on' : '')} onClick=${() => onEscolher(v)}>${t}</button>`;
  })}</div></div>`;

export const TagTipo = ({ t }) => { const c = TIPO_COR[t] || []; return html`<${Tag} t=${t} bg=${c[0]} fg=${c[1]} />`; };
export const TagCat = ({ c }) => (c ? html`<${Tag} t=${c.nome} bg=${c.cor_bg} fg=${c.cor_fg} />` : null);

// Excluir com confirmação em dois toques
export function BotaoExcluir({ texto = 'Excluir', confirmar, onExcluir }) {
  const [perg, setPerg] = useState(false);
  if (!perg) return html`<button class="btn perigo" onClick=${() => setPerg(true)}>${texto}</button>`;
  return html`<div class="alerta ruim"><span>${confirmar}</span>
    <div style="display:flex;gap:8px"><button class="btn perigo-cheio" style="flex:1" onClick=${onExcluir}>Excluir</button>
    <button class="btn sec" style="flex:1" onClick=${() => setPerg(false)}>Cancelar</button></div></div>`;
}

export const Icone = {
  inicio: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>`,
  orcamento: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01"/></svg>`,
  cartao: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>`,
  receber: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`,
  analise: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>`,
  fatura: html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>`
};

// Escolha de cor da etiqueta (valor = índice em CORES)
export const SeletorCor = ({ valor, onEscolher, rotulo = 'Cor da etiqueta' }) => html`<div class="rotulo">${rotulo}<div class="chips">${CORES.map(([n, bg, fg], i) =>
  html`<button type="button" aria-label=${n} title=${n} onClick=${() => onEscolher(i)} style=${{ width: '36px', height: '36px', borderRadius: '18px', background: bg, color: fg,
    border: '2px solid ' + (i === valor ? fg : 'transparent'), cursor: 'pointer', fontWeight: 700 }}>${i === valor ? '✓' : ''}</button>`)}</div></div>`;
export const indiceCor = (bg) => Math.max(0, CORES.findIndex((x) => x[1] === bg));
