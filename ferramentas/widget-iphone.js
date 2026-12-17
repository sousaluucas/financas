// Widget do App de Finanças para o iPhone — use no app Scriptable (grátis na App Store).
// Mostra: disponível no mês, quanto dá por semana e quanto falta das verbas (Gasolina, Limpeza…).
//
// COMO USAR
// 1. No Scriptable, toque em "+", cole este código e dê o nome "Finanças".
// 2. Na tela inicial: segure, "Editar", "+", Scriptable, escolha o tamanho e adicione.
// 3. Segure o widget, "Editar Widget": Script = Finanças, Ao Interagir = Abrir URL,
//    Parâmetro = o código secreto da casa (o mesmo do atalho do C6, em Ajustes no app).
// O código secreto fica só no seu iPhone. Ele não vai no código nem no repositório.

const APP = 'https://sousaluucas.github.io/financas/';
const TOKEN = (args.widgetParameter || '').trim();
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const COR = {
  fundo: new Color('#15181D'), tinta: Color.white(), suave: new Color('#9AA1AC'),
  verde: new Color('#4ADE80'), vermelho: new Color('#F87171'),
  barra: new Color('#818CF8'), trilho: new Color('#2A2E37'), alerta: new Color('#FBBF24'),
};

function brl(v, centavos = true) {
  const neg = v < 0; v = Math.abs(v); if (!centavos) v = Math.round(v);
  let [int, dec] = v.toFixed(2).split('.');
  int = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '−' : '') + 'R$ ' + int + (centavos ? ',' + dec : '');
}

// ---------- dados (com cópia guardada para quando estiver sem internet) ----------
const fm = FileManager.local();
const cache = fm.joinPath(fm.documentsDirectory(), 'financas-widget.json');

async function lerConfig() {
  const js = await new Request(APP + 'config.js').loadString();
  const url = (js.match(/SUPABASE_URL\s*=\s*['"]([^'"]+)/) || [])[1];
  const key = (js.match(/SUPABASE_KEY\s*=\s*['"]([^'"]+)/) || [])[1];
  if (!url || !key) throw new Error('config');
  return { url, key };
}

async function buscar() {
  const { url, key } = await lerConfig();
  const r = new Request(url + '/rest/v1/rpc/resumo_widget');
  r.method = 'POST';
  r.headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' };
  r.body = JSON.stringify({ p_token: TOKEN });
  const d = await r.loadJSON();
  if (r.response.statusCode !== 200) throw new Error(d.message || 'erro ' + r.response.statusCode);
  d.quando = Date.now();
  fm.writeString(cache, JSON.stringify(d));
  return d;
}

async function dados() {
  try { return await buscar(); }
  catch (e) {
    if (fm.fileExists(cache)) { const d = JSON.parse(fm.readString(cache)); d.antigo = true; return d; }
    return { erro: TOKEN ? 'Sem conexão com o app' : 'Coloque o código secreto no Parâmetro do widget' };
  }
}

// ---------- desenho ----------
function texto(pai, t, tam, cor, peso = 'regular') {
  const x = pai.addText(t);
  x.font = peso === 'bold' ? Font.boldRoundedSystemFont(tam) : peso === 'semibold' ? Font.semiboldRoundedSystemFont(tam) : Font.regularRoundedSystemFont(tam);
  x.textColor = cor; x.lineLimit = 1; x.minimumScaleFactor = 0.6;
  return x;
}

function barra(pai, largura, parte) {
  const trilho = pai.addStack();
  trilho.size = new Size(largura, 6); trilho.cornerRadius = 3; trilho.backgroundColor = COR.trilho;
  const cheio = trilho.addStack();
  cheio.size = new Size(Math.max(0, Math.min(1, parte)) * largura, 6); cheio.cornerRadius = 3; cheio.backgroundColor = COR.barra;
  trilho.addSpacer();
}

function blocoDisponivel(pai, d, grande) {
  const col = pai.addStack(); col.layoutVertically();
  const titulo = 'Disponível · ' + MESES[d.mes - 1] + (d.fechado ? ' · fechado' : '');
  texto(col, titulo, 13, COR.suave, 'semibold');
  col.addSpacer(2);
  texto(col, brl(d.disponivel), grande ? 34 : 26, d.disponivel < 0 ? COR.vermelho : COR.verde, 'bold');
  col.addSpacer(grande ? 10 : 6);
  texto(col, 'Por semana', 13, COR.suave);
  texto(col, brl(d.por_semana), grande ? 22 : 18, COR.tinta, 'semibold');
  texto(col, d.semanas + (d.semanas === 1 ? ' semana restante' : ' semanas restantes'), 12, COR.suave);
}

function blocoVerbas(pai, d, largura) {
  const col = pai.addStack(); col.layoutVertically();
  texto(col, 'Verbas', 13, COR.suave, 'semibold');
  if (!d.verbas.length) { col.addSpacer(4); texto(col, 'Nenhuma verba', 13, COR.suave); return; }
  d.verbas.slice(0, 3).forEach((v) => {
    col.addSpacer(8);
    const linha = col.addStack(); linha.size = new Size(largura, 0);
    texto(linha, v.nome, 13, COR.tinta, 'semibold'); linha.addSpacer();
    texto(linha, 'falta ' + brl(v.falta, false), 13, v.falta > 0 ? COR.tinta : COR.alerta);
    col.addSpacer(4);
    barra(col, largura, v.verba > 0 ? v.usado / v.verba : 0);
  });
}

function rodape(pai, d) {
  if (!d.antigo) return;
  pai.addSpacer(4);
  const h = new Date(d.quando);
  texto(pai, 'sem conexão · ' + String(h.getHours()).padStart(2, '0') + ':' + String(h.getMinutes()).padStart(2, '0'), 11, COR.alerta);
}

async function montar() {
  const d = await dados();
  const fam = config.widgetFamily || 'medium';
  const w = new ListWidget();
  w.url = APP;
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  // Tela bloqueada
  if (fam.startsWith('accessory')) {
    if (d.erro) { w.addText('Finanças: abra o widget'); return w; }
    if (fam === 'accessoryInline') { w.addText(brl(d.por_semana, false) + ' por semana'); return w; }
    if (fam === 'accessoryCircular') {
      const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
      const a = s.addText('semana'); a.font = Font.systemFont(9); a.centerAlignText();
      const b = s.addText(brl(d.por_semana, false).replace('R$ ', '')); b.font = Font.boldRoundedSystemFont(14); b.minimumScaleFactor = 0.5; b.centerAlignText();
      return w;
    }
    const t = w.addText('Disponível ' + brl(d.disponivel, false)); t.font = Font.semiboldRoundedSystemFont(14); t.minimumScaleFactor = 0.6;
    const p = w.addText(brl(d.por_semana, false) + ' por semana'); p.font = Font.boldRoundedSystemFont(17); p.minimumScaleFactor = 0.6;
    const v = (d.verbas || [])[0];
    if (v) { const x = w.addText(v.nome + ': falta ' + brl(v.falta, false)); x.font = Font.systemFont(12); x.minimumScaleFactor = 0.6; }
    return w;
  }

  w.backgroundColor = COR.fundo;
  w.setPadding(16, 16, 16, 16);
  if (d.erro || d.vazio) {
    texto(w, 'Finanças', 13, COR.suave, 'semibold'); w.addSpacer(6);
    const t = w.addText(d.erro || 'Nenhum mês no app'); t.font = Font.mediumRoundedSystemFont(14); t.textColor = COR.tinta;
    return w;
  }

  if (fam === 'small') {
    blocoDisponivel(w, d, false);
  } else if (fam === 'medium') {
    const linha = w.addStack(); linha.topAlignContent();
    blocoDisponivel(linha, d, false);
    linha.addSpacer(16);
    blocoVerbas(linha, d, 130);
  } else {
    blocoDisponivel(w, d, true);
    w.addSpacer(18);
    blocoVerbas(w, d, 280);
  }
  w.addSpacer();
  rodape(w, d);
  return w;
}

const widget = await montar();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
