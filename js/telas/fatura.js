import { html, useState, useEffect, brl, num, Tag, sb, CORES, NOMES_MES } from '../lib.js';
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
  const faturaAnt = base.faturas[base.faturas.findIndex((f) => f.id === selId) + 1];

  return html`
    <div class="topo"><div><h1>Fatura</h1><span class="sub">Análise da fatura do cartão</span></div></div>
    <div class="grade">
      <${Importar} casaId=${casaId} senhaSalva=${cfg.senha_zip || null} onImportou=${async (id) => { await carregarBase(); setSelId(id); }} />

      ${base.faturas.length > 0 && html`<section class="card">
        <h2>Faturas</h2>
        <div class="chips">${base.faturas.map((f) => html`<button class=${'chip' + (f.id === selId ? ' on' : '')} onClick=${() => setSelId(f.id)}>Venc. ${fmtData(f.vencimento)}</button>`)}</div>
      </section>`}

      ${atual && faturaSel && html`<${Analise} atual=${atual} anterior=${anterior} atualVenc=${faturaSel.vencimento}
        antVenc=${faturaAnt ? faturaAnt.vencimento : null} limite=${limite} />`}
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

// ---------- análise (mesma disposição do relatório original, nas cores do app) ----------
const CINZA = '#9AA1AC';
const VERMELHO = { bg: CORES[0][1], fg: CORES[0][2] };
const brlInt = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
const mesDe = (iso) => NOMES_MES[Number(String(iso).slice(5, 7)) - 1];
const anoDe = (iso) => String(iso).slice(0, 4);

const Secao = ({ t }) => html`<div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:var(--suave);margin:10px 0 -2px">${t}</div>`;

// Curva acumulada: lançamentos positivos do maior para o menor
function Pareto({ itens }) {
  const W = 640, H = 300, L = 72, R = 16, T = 12, B = 40;
  if (!itens.length) return html`<span class="muted">Sem lançamentos para mostrar.</span>`;
  const total = itens.reduce((s, l) => s + l.valor, 0);
  let acc = 0;
  const pts = itens.map((l, i) => { acc += l.valor; return { i, l, y: acc }; });
  const n = itens.length;
  const X = (i) => L + (n === 1 ? 0.5 : i / (n - 1)) * (W - L - R);
  const Y = (v) => T + (1 - v / total) * (H - T - B);
  const graduacoes = [0, 0.25, 0.5, 0.75, 1];
  return html`<svg viewBox=${`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Curva acumulada dos lançamentos" style="display:block">
    ${graduacoes.map((f) => html`<g>
      <line x1=${L} x2=${W - R} y1=${Y(total * f)} y2=${Y(total * f)} stroke="var(--linha)" />
      <text x=${L - 8} y=${Y(total * f) + 4} text-anchor="end" font-size="11" fill="var(--suave)">${brlInt(total * f)}</text>
    </g>`)}
    <path d=${pts.map((p, k) => `${k ? 'L' : 'M'}${X(p.i).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')} fill="none" stroke="var(--acento)" stroke-width="2" />
    ${pts.map((p) => html`<circle cx=${X(p.i)} cy=${Y(p.y)} r="3.5" fill="var(--acento)"><title>${p.l.descricao} · ${brl(p.l.valor)} · acumulado ${brl(p.y)}</title></circle>`)}
    <text x=${(L + W - R) / 2} y=${H - 8} text-anchor="middle" font-size="11" fill="var(--suave)">ordem decrescente de valor</text>
  </svg>`;
}

// Dispersão: cada lançamento por data (eixo X) e valor (eixo Y), na cor do grupo
function Dispersao({ lancs, corDe }) {
  const W = 640, H = 340, L = 72, R = 12, T = 12, B = 40;
  if (!lancs.length) return html`<span class="muted">Sem lançamentos para mostrar.</span>`;
  const datas = [...new Set(lancs.map((l) => l.data))].sort();
  const vals = lancs.map((l) => l.valor);
  const min = Math.min(0, ...vals);
  const max = Math.max(0, ...vals) * 1.05 || 1;
  const X = (d) => L + (datas.length === 1 ? 0.5 : datas.indexOf(d) / (datas.length - 1)) * (W - L - R);
  const Y = (v) => T + ((max - v) / (max - min || 1)) * (H - T - B);
  const passo = Math.ceil(datas.length / 10);
  const graduacoes = [0, 1, 2, 3, 4].map((j) => min + ((max - min) * j) / 4);
  return html`<svg viewBox=${`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Lançamentos por data e categoria" style="display:block">
    ${graduacoes.map((v) => html`<g>
      <line x1=${L} x2=${W - R} y1=${Y(v)} y2=${Y(v)} stroke="var(--linha)" />
      <text x=${L - 8} y=${Y(v) + 4} text-anchor="end" font-size="11" fill="var(--suave)">${brlInt(v)}</text>
    </g>`)}
    <line x1=${L} x2=${W - R} y1=${Y(0)} y2=${Y(0)} stroke="var(--suave)" stroke-dasharray="4 4" stroke-width="1" />
    ${datas.map((d, j) => (j % passo === 0 ? html`<text x=${X(d)} y=${H - B + 16} text-anchor="middle" font-size="10" fill="var(--suave)">${fmtDia(d)}</text>` : null))}
    ${lancs.map((l) => html`<circle cx=${X(l.data)} cy=${Y(l.valor)} r="4.5" fill=${corDe(l.grupo)} fill-opacity="0.85"><title>${l.descricao} · ${fmtDia(l.data)} · ${brl(l.valor)}</title></circle>`)}
  </svg>`;
}

function Analise({ atual, anterior, atualVenc, antVenc, limite }) {
  const [foraAberto, setForaAberto] = useState(false);

  // cores dos grupos: os 8 maiores ganham uma cor da paleta do app; o resto fica "Outros"
  const topNomes = atual.grupos.slice(0, 8).map((g) => g.nome);
  const estiloDe = (nome) => {
    const i = topNomes.indexOf(nome);
    if (i < 0) return { bg: '#F1F5F9', fg: '#5B6270', ponto: CINZA };
    const [, bg, fg] = CORES[i % CORES.length];
    return { bg, fg, ponto: fg };
  };

  const acomp = acompanhar(atual, anterior);
  // o total da fatura é o que o banco cobra: inclui os parcelados do mês (a análise é que os deixa de fora)
  const totalFatura = arred(atual.total + atual.parceladosTotal);
  const totalAnt = anterior ? arred(anterior.total + anterior.parceladosTotal) : null;
  const delta = totalAnt !== null ? arred(totalFatura - totalAnt) : null;
  const nomeAnt = antVenc ? mesDe(antVenc) : null;
  const datas = [...atual.incluidos, ...atual.parcelados].map((l) => l.data).sort();
  const periodo = datas.length ? `${fmtDia(datas[0])} a ${fmtData(datas[datas.length - 1])}` : '—';
  const positivos = atual.incluidos.filter((l) => l.valor > 0).sort((a, b) => b.valor - a.valor);
  // combustível já tem card próprio: o top 5 mostra o que não estava planejado
  const top5Grupos = atual.grupos.filter((g) => g.nome !== 'Combustível').slice(0, 5);
  const maior = atual.top5Lancamentos[0];
  const ofensorNome = atual.ofensor ? atual.ofensor.nome : null;
  const legenda = [...topNomes, ...(atual.grupos.length > 8 ? ['Outros'] : [])];
  const itensTexto = (g) => {
    const mostra = g.itens.slice(0, 8).map((i) => `${i.descricao} ${brl(i.valor)}`).join(' · ');
    const resto = g.itens.length - 8;
    return resto > 0 ? `${mostra} · e mais ${resto}` : mostra;
  };

  return html`
    <div style="grid-column:1/-1;display:flex;flex-direction:column;gap:14px">
      <div>
        <h2 style="margin:0;font-size:20px;font-weight:600">Análise da fatura — ${mesDe(atualVenc)} ${anoDe(atualVenc)}</h2>
        <span class="muted">Período: ${periodo} · Todos os cartões · Exclui pagamento da fatura anterior</span>
      </div>

      <${Secao} t="resumo geral" />
      <section class="card">
        <div class="mini">
          <div>
            <span>Total da fatura</span>
            <b style="font-size:22px">${brl(totalFatura)}</b>
            <span class="muted">Sem parcelados: ${brl(atual.total)}</span>
            ${delta === null
              ? html`<span class="muted">Sem fatura anterior para comparar</span>`
              : html`<span style=${{ fontSize: '12px', color: delta > 0 ? 'var(--vermelho)' : delta < 0 ? 'var(--verde)' : 'var(--suave)' }}>${delta > 0 ? '▲' : delta < 0 ? '▼' : '='} ${brl(Math.abs(delta))} vs ${nomeAnt} (${brl(totalAnt)})</span>`}
          </div>
          <div>
            <span>Maior lançamento</span>
            <b style="font-size:22px">${maior ? brl(maior.valor) : '—'}</b>
            <span class="muted">${maior ? maior.descricao : ''}</span>
          </div>
          <div>
            <span>Combustível</span>
            <b style=${{ fontSize: '22px', color: atual.combustivel.excesso > 0 ? 'var(--vermelho)' : 'var(--tinta)' }}>${brl(atual.combustivel.total)}</b>
            ${atual.combustivel.excesso > 0
              ? html`<span style="font-size:12px;color:var(--vermelho)">▲ acima do limite ${brl(limite)}</span>`
              : html`<span class="muted">dentro do limite de ${brl(limite)}</span>`}
          </div>
          <div>
            <span>Parcelados (fora da análise)</span>
            <b style="font-size:22px">${brl(atual.parceladosTotal)}</b>
            <span class="muted">${atual.parcelados.slice(0, 3).map((l) => `${l.descricao} ${l.parcela}`).join(' · ') || 'Nenhum neste mês'}</span>
          </div>
        </div>
      </section>

      <${Secao} t="top 5 maiores lançamentos únicos (excl. parcelados)" />
      <section class="card">
        <div class="lista">${atual.top5Lancamentos.map((l, i) => html`<div class="item">
          <div class="info" style="cursor:default">
            <span class="desc">#${i + 1} · ${l.descricao} <${Tag} t=${l.grupo} bg=${estiloDe(l.grupo).bg} fg=${estiloDe(l.grupo).fg} /> ${i === 0 && html`<${Tag} t="maior ofensor" bg=${VERMELHO.bg} fg=${VERMELHO.fg} />`}</span>
            <span class="muted">${fmtDia(l.data)} · cartão ${l.final}</span>
          </div>
          <span class="valor">${brl(l.valor)}</span></div>`)}</div>
      </section>

      <${Secao} t="top 5 grupos, sem combustível (excl. parcelados)" />
      <section class="card">
        <div class="lista">${top5Grupos.map((g, i) => {
          const ofensor = g.nome === ofensorNome;
          return html`<div class="item" style="flex-direction:column;align-items:stretch;gap:6px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="desc">#${i + 1} · ${g.nome} ${ofensor && html`<${Tag} t="maior ofensor" bg=${VERMELHO.bg} fg=${VERMELHO.fg} />`}</span>
              <span class="valor">${brl(g.total)}</span>
            </div>
            <span class="muted" style="border-left:2px solid var(--borda);padding-left:10px;line-height:1.9">${itensTexto(g)}</span>
          </div>`;
        })}</div>
      </section>

      <${Secao} t=${anterior ? `comparativo: ${mesDe(atualVenc)} vs ${nomeAnt}` : 'comparativo do mês'} />
      <section class="card">
        <div class="mini">
          ${acomp.map((a) => html`<div>
            <span>${a.nome}</span>
            <b style="font-size:18px">${brl(a.valor)}</b>
            ${a.anterior === null
              ? html`<span class="muted">sem fatura anterior</span>`
              : html`<span style=${{ fontSize: '12px', color: a.delta > 0 ? 'var(--vermelho)' : a.delta < 0 ? 'var(--verde)' : 'var(--suave)' }}>${a.delta > 0 ? '▲' : a.delta < 0 ? '▼' : '='} ${brl(Math.abs(a.delta))} vs ${nomeAnt} (${brl(a.anterior)})</span>`}
          </div>`)}
        </div>
      </section>

      <${Secao} t="gráfico 1 — curva acumulada (pareto)" />
      <section class="card"><${Pareto} itens=${positivos} /></section>

      <${Secao} t="gráfico 2 — lançamentos por data e categoria" />
      <section class="card">
        <div style="display:flex;flex-wrap:wrap;gap:8px 14px">${legenda.map((nome) => html`<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--suave)">
          <span style=${{ width: '10px', height: '10px', borderRadius: '3px', display: 'inline-block', background: estiloDe(nome).ponto }}></span>${nome}</span>`)}</div>
        <${Dispersao} lancs=${atual.incluidos} corDe=${(nome) => estiloDe(nome).ponto} />
      </section>

      <section class="card">
        <div class="linha-titulo"><h2>Fora da análise</h2>
          <button class="btn claro" style="padding:8px 12px" onClick=${() => setForaAberto(!foraAberto)}>${foraAberto ? 'Ocultar' : 'Ver'}</button></div>
        <span class="muted">Parcelados e estornos ficam fora da análise. O total da fatura inclui os parcelados do mês; o pagamento da fatura anterior não entra.</span>
        ${foraAberto && html`<div class="lista">
          ${atual.parcelados.map((l) => html`<div class="item"><div class="info"><span class="desc">${l.descricao}</span>
            <span class="muted">${fmtDia(l.data)} · parcela ${l.parcela} · cartão ${l.final}</span></div><span class="valor">${brl(l.valor)}</span></div>`)}
          ${atual.pares.map((p) => html`<div class="item"><div class="info"><span class="desc">${p.compra.descricao}</span>
            <span class="muted">estornado em ${fmtDia(p.estorno.data)}</span></div><span class="valor">${brl(p.compra.valor)}</span></div>`)}
          ${atual.pagamentos.map((p) => html`<div class="item"><div class="info"><span class="desc">Pagamento da fatura anterior</span>
            <span class="muted">${fmtDia(p.data)}</span></div><span class="valor">${brl(p.valor)}</span></div>`)}
        </div>`}
      </section>
    </div>`;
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
