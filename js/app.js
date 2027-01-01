import { html, render, useState, useEffect, sb } from './lib.js';
import { carregar, useDados, avisos } from './dados.js';
import { NOMES_MES } from './lib.js';
import { Icone } from './componentes.js';
import { Inicio } from './telas/inicio.js';
import { Orcamento } from './telas/orcamento.js';
import { Cartao } from './telas/cartao.js';
import { Receber } from './telas/receber.js';
import { Analise } from './telas/analise.js';
import { Fatura } from './telas/fatura.js';

const ABAS = [
  ['inicio', 'Início', Icone.inicio], ['orcamento', 'Orçamento', Icone.orcamento], ['cartao', 'Cartão', Icone.cartao],
  ['receber', 'Receber', Icone.receber], ['analise', 'Análise', Icone.analise], ['fatura', 'Fatura', Icone.fatura]
];
const urlDoApp = () => location.origin + location.pathname;

function Login({ modoInicial = 'entrar' }) {
  const [modo, setModo] = useState(modoInicial); // entrar | criar | esqueci | nova
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [msg, setMsg] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (e) => {
    e.preventDefault(); setOcupado(true); setMsg(null);
    let r;
    if (modo === 'entrar') r = await sb.auth.signInWithPassword({ email, password: senha });
    if (modo === 'criar') {
      r = await sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: urlDoApp() } });
      if (!r.error) setMsg('Conta criada! Abra o e-mail de confirmação que enviamos e toque no link.');
    }
    if (modo === 'esqueci') {
      r = await sb.auth.resetPasswordForEmail(email, { redirectTo: urlDoApp() });
      if (!r.error) setMsg('Enviamos um link para criar uma senha nova. Confira seu e-mail.');
    }
    if (modo === 'nova') {
      r = await sb.auth.updateUser({ password: senha });
      if (!r.error) { setMsg('Senha alterada.'); location.hash = ''; }
    }
    if (r && r.error) {
      const t = r.error.message || '';
      setMsg(/Invalid login/i.test(t) ? 'E-mail ou senha incorretos.' : /not confirmed/i.test(t) ? 'Confirme seu e-mail antes de entrar (veja a caixa de entrada).' : /least 6/i.test(t) ? 'A senha precisa ter pelo menos 6 caracteres.' : 'Não deu certo: ' + t);
    }
    setOcupado(false);
  };

  const titulo = { entrar: 'Entrar', criar: 'Criar conta', esqueci: 'Esqueci minha senha', nova: 'Criar senha nova' }[modo];
  return html`<div class="login"><form class="card" onSubmit=${enviar}>
    <div style="display:flex;align-items:center;gap:10px"><img src="icon.svg" width="40" height="40" alt="" /><b style="font-size:20px">Finanças</b></div>
    <h2 style="font-size:18px">${titulo}</h2>
    ${modo !== 'nova' && html`<label class="rotulo">E-mail<input class="entrada" type="email" autocomplete="username" required value=${email} onInput=${(e) => setEmail(e.target.value)} /></label>`}
    ${modo !== 'esqueci' && html`<label class="rotulo">Senha<input class="entrada" type="password" required minlength="6"
      autocomplete=${modo === 'entrar' ? 'current-password' : 'new-password'} value=${senha} onInput=${(e) => setSenha(e.target.value)} /></label>`}
    ${msg && html`<span class="muted" style="color:var(--tinta);background:var(--bg);padding:10px;border-radius:10px">${msg}</span>`}
    <button class="btn" disabled=${ocupado}>${ocupado ? 'Aguarde…' : titulo}</button>
    <div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;font-weight:600">
      ${modo === 'entrar' ? html`<a href="#" onClick=${(e) => { e.preventDefault(); setModo('criar'); setMsg(null); }}>Criar conta</a>
        <a href="#" onClick=${(e) => { e.preventDefault(); setModo('esqueci'); setMsg(null); }}>Esqueci minha senha</a>`
      : html`<a href="#" onClick=${(e) => { e.preventDefault(); setModo('entrar'); setMsg(null); }}>Voltar para entrar</a>`}
    </div>
  </form></div>`;
}

function Aviso() {
  const [t, setT] = useState(avisos.texto);
  useEffect(() => { avisos.ouvinte = setT; return () => { avisos.ouvinte = null; }; }, []);
  return t ? html`<div class="aviso" role="status">${t}</div>` : null;
}

// Mês que está aberto — sempre visível, e em amarelo quando não é o mês mais recente
function FaixaMes({ d }) {
  const atual = d.mes.id === d.meses[0].id;
  const nome = (m) => NOMES_MES[m.mes - 1][0].toUpperCase() + NOMES_MES[m.mes - 1].slice(1) + ' de ' + m.ano;
  return html`<div class=${'faixa-mes' + (d.mes.fechado ? ' fechado' : atual ? '' : ' antigo')}>
    <span class="rot">${d.mes.fechado ? 'Mês fechado · só leitura' : atual ? 'Mês aberto' : 'Atenção: você está num mês anterior'}</span>
    <label class="seletor"><span class="sr">Trocar mês</span>
      <select value=${d.mes.id} onChange=${(e) => carregar(e.target.value)}>
        ${d.meses.map((m) => html`<option value=${m.id}>${nome(m)}</option>`)}
      </select></label>
    ${!atual && html`<button class="btn" style="padding:8px 12px;font-size:13px" onClick=${() => carregar(d.meses[0].id)}>Voltar para ${NOMES_MES[d.meses[0].mes - 1]}</button>`}
  </div>`;
}

function Principal() {
  const d = useDados();
  const [aba, setAba] = useState(() => (location.hash.replace('#', '') || 'inicio'));
  useEffect(() => { carregar(); }, []);
  useEffect(() => {
    const f = () => setAba(location.hash.replace('#', '') || 'inicio');
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  const ir = (a) => { location.hash = a; window.scrollTo(0, 0); };

  if (d.erro) return html`<div class="login"><div class="card"><h2>Não consegui carregar seus dados</h2>
    <span class="muted">${d.erro}</span><button class="btn" onClick=${() => carregar()}>Tentar de novo</button>
    <button class="btn sec" onClick=${() => sb.auth.signOut()}>Sair</button></div></div>`;
  if (!d.pronto) return html`<div class="carregando">Carregando seus dados…</div>`;

  const base = aba.split('/')[0];
  const Tela = { inicio: Inicio, orcamento: Orcamento, cartao: Cartao, receber: Receber, analise: Analise, fatura: Fatura }[base] || Inicio;
  return html`<div class="app">
    <nav class="menu" aria-label="Abas">
      <span class="marca">Finanças</span>
      ${ABAS.map(([id, nome, ic]) => html`<button class=${base === id ? 'ativo' : ''} aria-current=${base === id ? 'page' : undefined} onClick=${() => ir(id)}>${ic}<span>${nome}</span></button>`)}
      <div class="rodape"><button class="btn sec" onClick=${() => ir('inicio/virar')}>Virar mês</button>
        <button class="btn sec" onClick=${() => sb.auth.signOut()}>Sair</button></div>
    </nav>
    <main class="conteudo"><${FaixaMes} d=${d} /><${Tela} d=${d} aba=${aba} ir=${ir} /></main>
    <${Aviso} />
  </div>`;
}

function Raiz() {
  const [sessao, setSessao] = useState(undefined);
  const [recuperando, setRecuperando] = useState(false);
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSessao(data.session));
    const { data } = sb.auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') setRecuperando(true);
      if (ev === 'USER_UPDATED') setRecuperando(false);
      setSessao(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  if (sessao === undefined) return html`<div class="carregando">Carregando…</div>`;
  if (recuperando) return html`<${Login} modoInicial="nova" />`;
  return sessao ? html`<${Principal} />` : html`<${Login} />`;
}

render(html`<${Raiz} />`, document.getElementById('app'));
