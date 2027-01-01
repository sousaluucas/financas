import { html, useState, useEffect, brl, num, Tag, sb } from '../lib.js';
import { BotaoExcluir } from '../componentes.js';
import { classificar, acompanhar, lerCsv, paraLancamentos, vencimentoDoNome, REGRAS_INICIAIS } from '../fatura-calc.js';

// ---------- dados ----------
const paraApp = (l) => ({ ...l, valor: Number(l.valor) });
const fmtData = (iso) => { const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
const fmtDia = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}`; };
const arred = (x) => Math.round(x * 100) / 100;

// Lê o CSV direto, ou abre o zip com senha (zip.js carrega só quando precisa)
async function lerArquivo(arquivo, senha) {
  if (!/\.zip$/i.test(arquivo.name)) return { texto: await arquivo.text(), nomeCsv: arquivo.name };
  const { ZipReader, BlobReader, TextWriter } = await import('https://esm.sh/@zip.js/zip.js@2.7.57');
  const leitor = new ZipReader(new BlobReader(arquivo), { password: senha || undefined });
  try {
    const entradas = await leitor.getEntries();
    const csv = entradas.find((e) => /\.csv$/i.test(e.filename));
    if (!csv) throw new Error('Não encontrei um CSV dentro desse zip.');
    const texto = await csv.getData(new TextWriter(), { password: senha || undefined });
    return { texto, nomeCsv: csv.filename };
  } catch (e) {
    if (/password/i.test(e.message || '')) throw new Error('Senha incorreta ou não informada.');
    throw e;
  } finally {
    await leitor.close();
  }
}

async function importarFatura({ casaId, arquivo, senha, vencimento }) {
  const { texto, nomeCsv } = await lerArquivo(arquivo, senha);
  const lancs = paraLancamentos(lerCsv(texto));
  if (!lancs.length) throw new Error('Não encontrei lançamentos nesse arquivo.');
  const venc = vencimento || vencimentoDoNome(arquivo.name) || vencimentoDoNome(nomeCsv);
  if (!venc) throw new Error('Não consegui descobrir o vencimento. Escolha a data e tente de novo.');

  const { data: fat, error } = await sb.from('faturas_importadas')
    .upsert({ casa_id: casaId, vencimento: venc, nome_arquivo: nomeCsv }, { onConflict: 'casa_id,vencimento' })
    .select().single();
  if (error) throw error;

  // reimportar a mesma fatura substitui os lançamentos dela
  const { error: erroApagar } = await sb.from('fatura_lancamentos').delete().eq('fatura_id', fat.id);
  if (erroApagar) throw erroApagar;
  const linhas = lancs.map((l) => ({ casa_id: casaId, fatura_id: fat.id, data: l.data, final: l.final, titular: l.titular,
    descricao: l.descricao, parcela: l.parcela, valor: l.valor }));
  for (let i = 0; i < linhas.length; i += 200) {
    const { error: erroInserir } = await sb.from('fatura_lancamentos').insert(linhas.slice(i, i + 200));
    if (erroInserir) throw erroInserir;
  }
  return { faturaId: fat.id, vencimento: venc, lancamentos: lancs.length };
}

// ---------- tela ----------
export function Fatura({ d }) {
  const casaId = d.casa.id;
  const [base, setBase] = useState(null); // { faturas, regras, config }
  const [erro, setErro] = useState(null);
  const [selId, setSelId] = useState(null);
  const [lancs, setLancs] = useState(null);
  const [anteriores, setAnteriores] = useState(null);

  const carregarBase = async () => {
    try {
      const [f, r, c] = await Promise.all([
        sb.from('faturas_importadas').select('*').eq('casa_id', casaId).order('vencimento', { ascending: false }),
        sb.from('fatura_regras').select('*').eq('casa_id', casaId).order('padrao'),
        sb.from('fatura_config').select('*').eq('casa_id', casaId).maybeSingle()
      ]);
      const falha = f.error || r.error || c.error;
      if (falha) throw falha;
      let regras = r.data;
      let config = c.data;
      if (!config || !config.regras_semeadas) {
        // primeira vez: começa com as regras de partida, que a casa pode editar
        await sb.from('fatura_regras').upsert(
          REGRAS_INICIAIS.map(([padrao, grupo]) => ({ casa_id: casaId, padrao, grupo })),
          { onConflict: 'casa_id,padrao', ignoreDuplicates: true });
        await sb.from('fatura_config').upsert({ casa_id: casaId, regras_semeadas: true }, { onConflict: 'casa_id' });
        regras = (await sb.from('fatura_regras').select('*').eq('casa_id', casaId).order('padrao')).data;
        config = (await sb.from('fatura_config').select('*').eq('casa_id', casaId).maybeSingle()).data;
      }
      setBase({ faturas: f.data, regras, config });
    } catch (e) {
      console.error(e);
      setErro(e.message || String(e));
    }
  };
  useEffect(() => { carregarBase(); }, []);

  useEffect(() => {
    if (base && (!selId || !base.faturas.some((f) => f.id === selId))) setSelId(base.faturas[0] ? base.faturas[0].id : null);
  }, [base]);

  // lançamentos da fatura escolhida e da anterior (para o comparativo)
  useEffect(() => {
    if (!base || !selId) { setLancs(null); setAnteriores(null); return; }
    const i = base.faturas.findIndex((f) => f.id === selId);
    const anterior = base.faturas[i + 1];
    let vivo = true;
    (async () => {
      const [a, b] = await Promise.all([
        sb.from('fatura_lancamentos').select('*').eq('fatura_id', selId).order('data'),
        anterior ? sb.from('fatura_lancamentos').select('*').eq('fatura_id', anterior.id) : Promise.resolve({ data: null, error: null })
      ]);
      if (!vivo) return;
      if (a.error || b.error) { setErro((a.error || b.error).message); return; }
      setLancs((a.data || []).map(paraApp));
      setAnteriores(b.data ? b.data.map(paraApp) : null);
    })();
    return () => { vivo = false; };
  }, [selId, base]);

  if (erro) return html`<section class="card"><h2>Não consegui abrir as faturas</h2><span class="muted">${erro}</span></section>`;
  if (!base) return html`<div class="carregando">Carregando faturas…</div>`;

  const cfg = base.config || {};
  const limite = Number(cfg.limite_combustivel) || 400;
  // a fatura inteira entra, de todos os cartões
  const opcoes = { regras: base.regras, limite };
  const atual = lancs && lancs.length ? classificar(lancs, opcoes) : null;
  const anterior = anteriores && anteriores.length ? classificar(anteriores, opcoes) : null;
  const faturaSel = base.faturas.find((f) => f.id === selId);

  return html`
    <div class="topo"><div><h1>Fatura</h1><span class="sub">Análise da fatura do cartão</span></div></div>
    <div class="grade">
      <${Importar} casaId=${casaId} senhaSalva=${cfg.senha_zip || null} onImportou=${async (id) => { await carregarBase(); setSelId(id); }} />

      ${base.faturas.length > 0 && html`<section class="card">
        <h2>Faturas</h2>
        <div class="chips">${base.faturas.map((f) => html`<button class=${'chip' + (f.id === selId ? ' on' : '')} onClick=${() => setSelId(f.id)}>Venc. ${fmtData(f.vencimento)}</button>`)}</div>
      </section>`}

      ${atual && faturaSel && html`<${Analise} atual=${atual} anterior=${anterior} vencimento=${faturaSel.vencimento}
        limite=${limite} />`}
      ${!base.faturas.length && html`<section class="card"><span class="muted">Importe a primeira fatura para ver a análise.</span></section>`}
      ${base.faturas.length > 0 && faturaSel && html`<section class="card" style="align-items:flex-start">
        <span class="muted">Apagar esta fatura remove os lançamentos dela da análise.</span>
        <${BotaoExcluir} texto="Apagar esta fatura" confirmar=${`Apagar a fatura de ${fmtData(faturaSel.vencimento)}?`}
          onExcluir=${async () => { await sb.from('faturas_importadas').delete().eq('id', faturaSel.id); setSelId(null); await carregarBase(); }} />
      </section>`}

      <${Configuracao} casaId=${casaId} config=${cfg} onSalvo=${carregarBase} />
      <${Regras} casaId=${casaId} regras=${base.regras} onMudou=${carregarBase} />
    </div>`;
}

// ---------- importar ----------
function Importar({ casaId, senhaSalva, onImportou }) {
  const [arquivo, setArquivo] = useState(null);
  const [senha, setSenha] = useState('');
  const [vencManual, setVencManual] = useState('');
  const [status, setStatus] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const zip = !!arquivo && /\.zip$/i.test(arquivo.name);
  const venc = arquivo ? vencimentoDoNome(arquivo.name) : null;
  const precisaSenha = zip && !senhaSalva;
  const pronto = !!arquivo && !ocupado && (!precisaSenha || !!senha) && (!!venc || !!vencManual);

  const enviar = async () => {
    setOcupado(true);
    setStatus(null);
    try {
      const r = await importarFatura({ casaId, arquivo, senha: senhaSalva || senha, vencimento: vencManual || venc });
      setStatus({ ok: true, texto: `Fatura de ${fmtData(r.vencimento)} importada: ${r.lancamentos} lançamentos.` });
      setArquivo(null);
      setSenha('');
      setVencManual('');
      await onImportou(r.faturaId);
    } catch (e) {
      console.error(e);
      setStatus({ ok: false, texto: e.message || 'Não consegui importar.' });
    }
    setOcupado(false);
  };

  return html`<section class="card">
    <h2>Importar fatura</h2>
    <span class="muted">Suba o CSV ou o zip que o C6 envia. A análise usa só o que está nesse arquivo.</span>
    <input type="file" accept=".csv,.zip,text/csv,application/zip" onChange=${(e) => { setArquivo(e.target.files[0] || null); setStatus(null); }} />
    ${precisaSenha && html`<label class="rotulo">Senha do zip
      <input class="entrada" type="password" autocomplete="off" value=${senha} onInput=${(e) => setSenha(e.target.value)} /></label>`}
    ${arquivo && !venc && html`<label class="rotulo">Vencimento da fatura
      <input class="entrada" type="date" value=${vencManual} onInput=${(e) => setVencManual(e.target.value)} /></label>`}
    ${status && html`<span class="muted" style=${{ color: status.ok ? 'var(--verde)' : 'var(--vermelho)' }}>${status.texto}</span>`}
    <button class="btn" disabled=${!pronto} onClick=${enviar}>${ocupado ? 'Importando…' : 'Importar'}</button>
  </section>`;
}

// ---------- análise ----------
function Analise({ atual, anterior, vencimento, limite }) {
  const [grupoAberto, setGrupoAberto] = useState(null);
  const [foraAberto, setForaAberto] = useState(false);
  const acomp = acompanhar(atual, anterior);
  const delta = anterior ? arred(atual.total - anterior.total) : null;
  const ofensor = atual.ofensor;
  const maxGrupo = Math.max(1, ...atual.top5Grupos.map((g) => g.total));

  return html`
    <section class="card">
      <span class="muted">Fatura de ${fmtData(vencimento)} · todos os cartões</span>
      <span style="font-size:30px;font-weight:700">${brl(atual.total)}</span>
      ${delta !== null && html`<span class="muted">${delta > 0 ? '▲ ' : delta < 0 ? '▼ ' : ''}${brl(Math.abs(delta))} ${delta > 0 ? 'a mais' : delta < 0 ? 'a menos' : 'igual'} que a fatura anterior (${brl(anterior.total)})</span>`}
      <div class="mini">
        <div><span>Maior ofensor</span><b>${ofensor ? ofensor.nome : '—'}</b><span class="muted">${ofensor ? brl(ofensor.total) + ' · ' + Math.round(ofensor.pct * 100) + '% da fatura' : ''}</span></div>
        <div style=${atual.combustivel.excesso > 0 ? { background: '#FEF2F2' } : undefined}>
          <span>Combustível</span><b>${brl(atual.combustivel.total)}</b>
          <span class="muted">${atual.combustivel.excesso > 0 ? 'passou ' + brl(atual.combustivel.excesso) + ' do limite de ' + brl(limite) : 'dentro do limite de ' + brl(limite)}</span>
        </div>
        <div><span>Parcelados (fora)</span><b>${brl(atual.parceladosTotal)}</b><span class="muted">${atual.parcelados.length} parcelas deste mês</span></div>
      </div>
    </section>

    <section class="card">
      <h2>Top 5 grupos</h2>
      <span class="muted">Toque num grupo para ver os lançamentos.</span>
      <div class="lista">${atual.top5Grupos.map((g) => html`<div style="border-bottom:1px solid var(--linha)">
        <button onClick=${() => setGrupoAberto(grupoAberto === g.nome ? null : g.nome)} aria-expanded=${grupoAberto === g.nome}
          style="width:100%;display:flex;flex-direction:column;gap:6px;background:none;border:none;padding:10px 0;cursor:pointer;text-align:left">
          <span style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <span style="display:flex;align-items:center;gap:6px"><${Tag} t=${g.nome} bg="#EEF0FF" fg="#3730A3" /><span class="muted">${Math.round(g.pct * 100)}%</span></span>
            <span class="valor">${brl(g.total)} <span class="muted">${grupoAberto === g.nome ? '▴' : '▾'}</span></span></span>
          <span class="barra" style="height:8px"><div style=${{ width: (g.total / maxGrupo) * 100 + '%' }}></div></span>
        </button>
        ${grupoAberto === g.nome && html`<div style="display:flex;flex-direction:column;gap:6px;padding:0 0 12px 10px">${g.itens.map((i) =>
          html`<div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;color:#3F4652"><span>${fmtDia(i.data)} · ${i.descricao}</span><span>${brl(i.valor)}</span></div>`)}</div>`}
      </div>`)}</div>
    </section>

    <section class="card">
      <h2>Top 5 lançamentos</h2>
      <div class="lista">${atual.top5Lancamentos.map((l) => html`<div class="item">
        <div class="info"><span class="desc">${l.descricao}</span><span class="muted">${fmtDia(l.data)} · ${l.grupo}</span></div>
        <span class="valor">${brl(l.valor)}</span></div>`)}</div>
    </section>

    <section class="card">
      <h2>Acompanhamento</h2>
      <span class="muted">${anterior ? 'Comparado com a fatura anterior.' : 'Importe a fatura anterior para ver a variação.'}</span>
      <div class="lista">${acomp.map((a) => html`<div class="item" style="padding:8px 0">
        <div class="info"><span class="desc">${a.nome}</span>
          ${a.nome === 'Combustível' && a.valor > limite && html`<span class="muted" style="color:var(--vermelho)">acima do limite</span>`}</div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px">
          <span class="valor">${brl(a.valor)}</span>
          ${a.anterior !== null && html`<span class="muted">${a.delta > 0 ? '▲' : a.delta < 0 ? '▼' : '='} ${brl(Math.abs(a.delta))} · antes ${brl(a.anterior)}</span>`}
        </div></div>`)}</div>
    </section>

    <section class="card">
      <div class="linha-titulo"><h2>Fora da análise</h2>
        <button class="btn claro" style="padding:8px 12px" onClick=${() => setForaAberto(!foraAberto)}>${foraAberto ? 'Ocultar' : 'Ver'}</button></div>
      <span class="muted">Parcelados, estornos e pagamento da fatura anterior não entram nos totais.</span>
      ${foraAberto && html`<div class="lista">
        ${atual.parcelados.map((l) => html`<div class="item"><div class="info"><span class="desc">${l.descricao}</span>
          <span class="muted">${fmtDia(l.data)} · parcela ${l.parcela} · cartão ${l.final}</span></div><span class="valor">${brl(l.valor)}</span></div>`)}
        ${atual.pares.map((p) => html`<div class="item"><div class="info"><span class="desc">${p.compra.descricao}</span>
          <span class="muted">estornado em ${fmtDia(p.estorno.data)}</span></div><span class="valor">${brl(p.compra.valor)}</span></div>`)}
        ${atual.pagamentos.map((p) => html`<div class="item"><div class="info"><span class="desc">Pagamento da fatura anterior</span>
          <span class="muted">${fmtDia(p.data)}</span></div><span class="valor">${brl(p.valor)}</span></div>`)}
      </div>`}
    </section>`;
}

// ---------- configuração ----------
function Configuracao({ casaId, config, onSalvo }) {
  const [limite, setLimite] = useState(String(config.limite_combustivel ?? 400).replace('.', ','));
  const [senha, setSenha] = useState('');
  const [msg, setMsg] = useState(null);

  const salvar = async (patch) => {
    const { error } = await sb.from('fatura_config').upsert({ casa_id: casaId, ...patch }, { onConflict: 'casa_id' });
    if (error) { setMsg('Não consegui salvar: ' + error.message); return; }
    setMsg('Salvo.');
    await onSalvo();
  };

  return html`<section class="card">
    <h2>Configurações</h2>
    <label class="rotulo">Limite de combustível (R$)
      <input class="entrada" inputmode="decimal" value=${limite} onInput=${(e) => setLimite(e.target.value)}
        onBlur=${() => salvar({ limite_combustivel: num(limite) })} /></label>
    <label class="rotulo">Senha dos zips
      <input class="entrada" type="password" autocomplete="off" value=${senha}
        placeholder=${config.senha_zip ? 'Senha salva — digite para trocar' : 'Nenhuma senha salva'} onInput=${(e) => setSenha(e.target.value)} /></label>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn claro" disabled=${!senha} onClick=${() => { salvar({ senha_zip: senha }); setSenha(''); }}>Salvar senha</button>
      ${config.senha_zip && html`<button class="btn sec" onClick=${() => salvar({ senha_zip: null })}>Apagar senha</button>`}
    </div>
    <span class="muted">A senha fica no banco da sua casa, liberada só para o seu login. Ela não vai para o repositório.</span>
    ${msg && html`<span class="muted">${msg}</span>`}
  </section>`;
}

// ---------- regras de grupo ----------
function Regras({ casaId, regras, onMudou }) {
  const [padrao, setPadrao] = useState('');
  const [grupo, setGrupo] = useState('');

  const adicionar = async () => {
    if (!padrao.trim() || !grupo.trim()) return;
    const { error } = await sb.from('fatura_regras').upsert(
      { casa_id: casaId, padrao: padrao.trim().toUpperCase(), grupo: grupo.trim() }, { onConflict: 'casa_id,padrao' });
    if (error) return;
    setPadrao('');
    setGrupo('');
    await onMudou();
  };
  const remover = async (id) => { await sb.from('fatura_regras').delete().eq('id', id); await onMudou(); };

  return html`<section class="card">
    <h2>Grupos por estabelecimento</h2>
    <span class="muted">Se o nome do estabelecimento contém o trecho, o lançamento vai para o grupo. Sem regra, o grupo é o próprio nome do estabelecimento. Mesmo nome, mesmo grupo.</span>
    <div class="lista">${regras.map((r) => html`<div class="item">
      <div class="info"><span class="desc">${r.padrao}</span><span class="muted">vai para ${r.grupo}</span></div>
      <button class="btn sec" style="padding:6px 10px" aria-label=${'Remover ' + r.padrao} onClick=${() => remover(r.id)}>✕</button></div>`)}</div>
    <div class="dois">
      <label class="rotulo">Trecho do nome<input class="entrada" placeholder="Ex.: NFS" value=${padrao} onInput=${(e) => setPadrao(e.target.value)} /></label>
      <label class="rotulo">Grupo<input class="entrada" placeholder="Ex.: Compras online" value=${grupo} onInput=${(e) => setGrupo(e.target.value)} /></label>
    </div>
    <button class="btn claro" onClick=${adicionar}>Adicionar regra</button>
  </section>`;
}
