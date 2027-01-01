import { html, useState, useEffect, brl, num, Tag, sb, CORES, NOMES_MES } from '../lib.js';
import { BotaoExcluir } from '../componentes.js';
import { carregar } from '../dados.js';
import { classificar, acompanhar, lerCsv, paraLancamentos, vencimentoDoNome, REGRAS_INICIAIS, chaveDaRegra, nomeDeGrupo, mesDeReferencia, mesVizinho } from '../fatura-calc.js';

// ---------- dados ----------
const paraApp = (l) => ({ ...l, valor: Number(l.valor) });
const fmtData = (iso) => { const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
const fmtDia = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}`; };
const arred = (x) => Math.round(x * 100) / 100;
// Dia 1 do mês das compras (ex.: fatura que vence em 05/01 → 2026-12-01). Formatar com mesDe/anoDe.
const refISO = (venc) => `${mesDeReferencia(venc)}-01`;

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
  // dados da fatura do mês escolhido e da anterior: { id, lancs, anteriores }
  const [dados, setDados] = useState(null);

  // o mês escolhido no topo do app é o mês das compras; a fatura dele é a que vence no mês seguinte
  const refSel = `${d.mes.ano}-${String(d.mes.mes).padStart(2, '0')}`;
  const refAnt = mesVizinho(refSel, -1);
  const faturaSel = base ? base.faturas.find((f) => mesDeReferencia(f.vencimento) === refSel) || null : null;
  const faturaAnt = base ? base.faturas.find((f) => mesDeReferencia(f.vencimento) === refAnt) || null : null;
  const idSel = faturaSel ? faturaSel.id : null;
  const idAnt = faturaAnt ? faturaAnt.id : null;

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
      // grafias antigas da mesma categoria (ex.: "restaurante") passam a ser o nome certo, e a regra é corrigida no banco
      const nomes = regras.map((r) => r.grupo);
      const corrigir = regras.filter((r) => nomeDeGrupo(r.grupo, nomes) !== r.grupo);
      if (corrigir.length) {
        await Promise.allSettled(corrigir.map((r) => sb.from('fatura_regras').update({ grupo: nomeDeGrupo(r.grupo, nomes) }).eq('id', r.id)));
        regras = regras.map((r) => ({ ...r, grupo: nomeDeGrupo(r.grupo, nomes) }));
      }
      setBase({ faturas: f.data, regras, config });
    } catch (e) {
      console.error(e);
      setErro(e.message || String(e));
    }
  };
  useEffect(() => { carregarBase(); }, []);

  // lançamentos da fatura do mês escolhido e da anterior (para o comparativo)
  useEffect(() => {
    if (!base) return;
    if (!idSel) { setDados(null); return; }
    let vivo = true;
    (async () => {
      const [a, b] = await Promise.all([
        sb.from('fatura_lancamentos').select('*').eq('fatura_id', idSel).order('data'),
        idAnt ? sb.from('fatura_lancamentos').select('*').eq('fatura_id', idAnt) : Promise.resolve({ data: null, error: null })
      ]);
      if (!vivo) return;
      if (a.error || b.error) { setErro((a.error || b.error).message); return; }
      setDados({ id: idSel, lancs: (a.data || []).map(paraApp), anteriores: b.data ? b.data.map(paraApp) : null });
    })();
    return () => { vivo = false; };
  }, [idSel, idAnt, base]);

  if (erro) return html`<section class="card"><h2>Não consegui abrir as faturas</h2><span class="muted">${erro}</span></section>`;
  if (!base) return html`<div class="carregando">Carregando faturas…</div>`;

  const cfg = base.config || {};
  const limite = Number(cfg.limite_combustivel) || 400;
  // a fatura inteira entra, de todos os cartões
  const opcoes = { regras: base.regras, limite };
  const lancs = dados && dados.id === idSel ? dados.lancs : null;
  const anteriores = dados && dados.id === idSel ? dados.anteriores : null;
  const atual = lancs && lancs.length ? classificar(lancs, opcoes) : null;
  const anterior = anteriores && anteriores.length ? classificar(anteriores, opcoes) : null;
  // sugestões para trocar a categoria: as que já existem nas regras e nesta fatura
  const nomesCategorias = [...base.regras.map((r) => r.grupo), ...(atual ? atual.grupos.map((g) => g.nome) : [])];
  const categorias = [...new Set(nomesCategorias.map((n) => nomeDeGrupo(n, nomesCategorias)))]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  return html`
    <div class="topo"><div><h1>Fatura</h1><span class="sub">Análise da fatura do cartão</span></div></div>
    <div class="grade">
      <${Importar} casaId=${casaId} senhaSalva=${cfg.senha_zip || null} onImportou=${async (_id, venc) => { await carregarBase(); const ref = mesDeReferencia(venc); if (ref !== refSel) irParaMes(d, ref); }} />

      ${!faturaSel
        ? html`<${SemFatura} refSel=${refSel} meses=${base.faturas.map((f) => mesDeReferencia(f.vencimento))} temFaturas=${base.faturas.length > 0} />`
        : !lancs ? html`<section class="card"><span class="muted">Carregando a análise…</span></section>`
        : !atual ? html`<section class="card"><span class="muted">Esta fatura não tem lançamentos.</span></section>`
        : html`<${Analise} atual=${atual} anterior=${anterior} atualVenc=${faturaSel.vencimento}
        antVenc=${faturaAnt ? faturaAnt.vencimento : null} limite=${limite} casaId=${casaId} categorias=${categorias} onMudou=${carregarBase} />`}
      ${faturaSel && html`<section class="card" style="align-items:flex-start">
        <span class="muted">Apagar esta fatura remove os lançamentos dela da análise.</span>
        <${BotaoExcluir} texto="Apagar esta fatura" confirmar=${`Apagar a fatura de ${mesDe(refISO(faturaSel.vencimento))} (venc. ${fmtData(faturaSel.vencimento)})?`}
          onExcluir=${async () => { await sb.from('faturas_importadas').delete().eq('id', faturaSel.id); await carregarBase(); }} />
      </section>`}

      <${Configuracao} casaId=${casaId} config=${cfg} onSalvo=${carregarBase} />
      <${Regras} casaId=${casaId} regras=${base.regras} onMudou=${carregarBase} />
    </div>`;
}

// Mês escolhido sem fatura importada: explica de onde a análise vem
function SemFatura({ refSel, meses, temFaturas }) {
  const nomeDoMes = (ref) => NOMES_MES[Number(ref.slice(5, 7)) - 1];
  const nome = (ref) => `${nomeDoMes(ref)} ${ref.slice(0, 4)}`;
  return html`<section class="card">
    <h2>Sem fatura de ${nome(refSel)}</h2>
    <span class="muted">As compras de ${nomeDoMes(refSel)} aparecem aqui quando a fatura que vence em ${nomeDoMes(mesVizinho(refSel, 1))} for importada.</span>
    ${temFaturas
      ? html`<span class="muted">Já importadas: ${[...new Set(meses)].sort().reverse().map(nome).join(' · ')}</span>`
      : html`<span class="muted">Importe a primeira fatura para ver a análise.</span>`}
  </section>`;
}

// Troca o mês do app para o mês das compras da fatura importada (se o mês existir no app)
function irParaMes(d, ref) {
  const m = d.meses.find((x) => Number(x.ano) === Number(ref.slice(0, 4)) && Number(x.mes) === Number(ref.slice(5, 7)));
  if (m) carregar(m.id);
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
      setStatus({ ok: true, texto: `Fatura de ${mesDe(refISO(r.vencimento))} (venc. ${fmtData(r.vencimento)}) importada: ${r.lancamentos} lançamentos.` });
      setArquivo(null);
      setSenha('');
      setVencManual('');
      await onImportou(r.faturaId, r.vencimento);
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
    ${arquivo && (vencManual || venc) && html`<span class="muted">Compras de ${mesDe(refISO(vencManual || venc))} ${anoDe(refISO(vencManual || venc))}, vencimento ${fmtData(vencManual || venc)}.</span>`}
    ${status && html`<span class="muted" style=${{ color: status.ok ? 'var(--verde)' : 'var(--vermelho)' }}>${status.texto}</span>`}
    <button class="btn" disabled=${!pronto} onClick=${enviar}>${ocupado ? 'Importando…' : 'Importar'}</button>
  </section>`;
}

// ---------- análise (mesma disposição do relatório original, nas cores do app) ----------
const VERMELHO = { bg: CORES[0][1], fg: CORES[0][2] };
const mesDe = (iso) => NOMES_MES[Number(String(iso).slice(5, 7)) - 1];
const anoDe = (iso) => String(iso).slice(0, 4);

const Secao = ({ t }) => html`<div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:var(--suave);margin:10px 0 -2px">${t}</div>`;

function Analise({ atual, anterior, atualVenc, antVenc, limite, casaId, categorias, onMudou }) {
  const [foraAberto, setForaAberto] = useState(false);

  // cores dos grupos: os 8 maiores ganham uma cor da paleta do app; o resto fica cinza
  const topNomes = atual.grupos.slice(0, 8).map((g) => g.nome);
  const corDe = (nome) => {
    const i = topNomes.indexOf(nome);
    if (i < 0) return { bg: '#F1F5F9', fg: '#5B6270' };
    const [, bg, fg] = CORES[i % CORES.length];
    return { bg, fg };
  };

  const acomp = acompanhar(atual, anterior);
  // o total da fatura é o que o banco cobra: inclui os parcelados do mês (a análise é que os deixa de fora)
  const totalFatura = arred(atual.total + atual.parceladosTotal);
  const totalAnt = anterior ? arred(anterior.total + anterior.parceladosTotal) : null;
  const delta = totalAnt !== null ? arred(totalFatura - totalAnt) : null;
  const nomeAnt = antVenc ? mesDe(refISO(antVenc)) : null;
  const datas = [...atual.incluidos, ...atual.parcelados].map((l) => l.data).sort();
  const periodo = datas.length ? `${fmtDia(datas[0])} a ${fmtData(datas[datas.length - 1])}` : '—';
  // combustível já tem card próprio: o top 5 mostra o que não estava planejado
  const top5Grupos = atual.grupos.filter((g) => g.nome !== 'Combustível').slice(0, 5);
  const maior = atual.top5Lancamentos[0];
  const ofensorNome = atual.ofensor ? atual.ofensor.nome : null;
  const itensTexto = (g) => {
    const mostra = g.itens.slice(0, 8).map((i) => `${i.descricao} ${brl(i.valor)}`).join(' · ');
    const resto = g.itens.length - 8;
    return resto > 0 ? `${mostra} · e mais ${resto}` : mostra;
  };

  return html`
    <div style="grid-column:1/-1;display:flex;flex-direction:column;gap:14px">
      <div>
        <h2 style="margin:0;font-size:20px;font-weight:600">Análise da fatura — ${mesDe(refISO(atualVenc))} ${anoDe(refISO(atualVenc))}</h2>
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
            <span class="desc">#${i + 1} · ${l.descricao} <${Tag} t=${l.grupo} bg=${corDe(l.grupo).bg} fg=${corDe(l.grupo).fg} /> ${i === 0 && html`<${Tag} t="maior ofensor" bg=${VERMELHO.bg} fg=${VERMELHO.fg} />`}</span>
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

      <${Secao} t=${anterior ? `comparativo: ${mesDe(refISO(atualVenc))} vs ${nomeAnt}` : 'comparativo do mês'} />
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

      <${Secao} t="todas as categorias (excl. parcelados)" />
      <${Categorias} casaId=${casaId} grupos=${atual.grupos} categorias=${categorias || []} corDe=${corDe} onMudou=${onMudou} />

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

// Todas as categorias da fatura, com os lançamentos de cada uma. Trocar a categoria de um lançamento
// grava uma regra para o estabelecimento: ela vale nesta fatura e nas próximas (ver "Grupos por estabelecimento").
function Categorias({ casaId, grupos, categorias, corDe, onMudou }) {
  const [erro, setErro] = useState(null);
  const [abertas, setAbertas] = useState({}); // nomes das categorias abertas; as demais começam recolhidas
  const alternar = (nome) => setAbertas((a) => ({ ...a, [nome]: !a[nome] }));

  const trocar = async (l, digitado) => {
    const texto = digitado.trim();
    if (!texto) return;
    // nome certo da categoria, ou o que a casa já usa (sem diferença de maiúscula, acento ou plural)
    const grupo = nomeDeGrupo(texto, categorias);
    if (grupo === l.grupo) return;
    const { error } = await sb.from('fatura_regras').upsert(
      { casa_id: casaId, padrao: chaveDaRegra(l.descricao), grupo }, { onConflict: 'casa_id,padrao' });
    if (error) { setErro('Não consegui salvar a categoria: ' + error.message); return; }
    setErro(null);
    // abre a categoria de destino, para o lançamento não sumir da tela
    setAbertas((a) => ({ ...a, [grupo]: true }));
    await onMudou();
  };

  return html`<section class="card">
    <datalist id="categorias-fatura">${categorias.map((c) => html`<option value=${c}></option>`)}</datalist>
    <span class="muted">Toque numa categoria para ver os lançamentos. Troque a categoria no campo ao lado do valor: a mudança vale para todos os lançamentos do mesmo estabelecimento, nesta fatura e nas próximas.</span>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn claro" style="padding:6px 10px" onClick=${() => setAbertas(Object.fromEntries(grupos.map((g) => [g.nome, true])))}>Expandir todas</button>
      <button class="btn sec" style="padding:6px 10px" onClick=${() => setAbertas({})}>Recolher todas</button>
    </div>
    ${erro && html`<span style="font-size:12px;color:var(--vermelho)">${erro}</span>`}
    ${grupos.map((g) => {
      const cor = corDe(g.nome);
      const aberta = !!abertas[g.nome];
      return html`<div style="display:flex;flex-direction:column;gap:4px">
        <button onClick=${() => alternar(g.nome)} aria-expanded=${aberta ? 'true' : 'false'}
          style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:none;border:none;padding:10px 0;cursor:pointer;font:inherit;color:inherit;text-align:left;width:100%;border-top:1px solid var(--borda)">
          <span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span aria-hidden="true" style="color:var(--suave);font-size:12px;width:12px">${aberta ? '▾' : '▸'}</span><${Tag} t=${g.nome} bg=${cor.bg} fg=${cor.fg} />
            <span class="muted">${g.itens.length} ${g.itens.length === 1 ? 'lançamento' : 'lançamentos'} · ${Math.round(g.pct * 100)}% da fatura</span></span>
          <span class="valor">${brl(g.total)}</span>
        </button>
        ${aberta && html`<div class="lista">${g.itens.map((l) => html`<div class="item" style="flex-wrap:wrap">
          <div class="info" style="cursor:default;flex:1 1 220px"><span class="desc">${l.descricao}</span>
            <span class="muted">${fmtDia(l.data)} · cartão ${l.final}</span></div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-left:auto">
            <input class="entrada" style="width:180px;padding:6px 8px" list="categorias-fatura" value=${l.grupo}
              aria-label=${'Categoria de ' + l.descricao} onChange=${(e) => trocar(l, e.target.value)} />
            <span class="valor">${brl(l.valor)}</span></div>
        </div>`)}</div>`}
      </div>`;
    })}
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
      { casa_id: casaId, padrao: padrao.trim().toUpperCase(), grupo: nomeDeGrupo(grupo, regras.map((r) => r.grupo)) }, { onConflict: 'casa_id,padrao' });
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
