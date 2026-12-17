// Widget do App de Finanças para o iPhone — use no app Scriptable (grátis na App Store).
// Mostra: disponível no mês, quanto dá por semana e quanto falta das verbas (Gasolina, Limpeza…).
//
// COMO USAR
// 1. No Scriptable, toque em "+", cole este código e dê o nome "Finanças".
// 2. Na tela inicial: segure, "Editar", "+", Scriptable, escolha o tamanho e adicione.
// 3. Cole o código secreto da casa (o mesmo do atalho do C6, em Ajustes no app) em TOKEN_AQUI, logo abaixo,
//    ou no campo Parâmetro do widget. Depois: segure o widget, "Editar Widget", Script = Finanças.
// O código secreto fica só no seu iPhone. Ele não vai no código nem no repositório.

const APP = 'https://sousaluucas.github.io/financas/';
// ▼▼▼ COLE O SEU CÓDIGO SECRETO ENTRE AS ASPAS ABAIXO (ou deixe vazio e use o Parâmetro do widget) ▼▼▼
const TOKEN_AQUI = '';
// ▲▲▲
const TOKEN = (args.widgetParameter || TOKEN_AQUI || '').trim();
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const COR = {
  topo: new Color('#E0F2FE'), base: new Color('#EDE9FE'), vidro: new Color('#FFFFFF', 0.65),
  tinta: new Color('#15181D'), suave: new Color('#4B5563'),
  vermelho: new Color('#DC2626'), indigo: new Color('#4F46E5'), alerta: new Color('#B45309'),
  aneis: ['#4F46E5', '#0284C7', '#0D9488'],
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
    return { erro: TOKEN ? 'Sem conexão com o app' : 'Cole o código secreto em TOKEN_AQUI, no script' };
  }
}

// ---------- desenho ----------
function texto(pai, t, tam, cor, peso = 'regular') {
  const x = pai.addText(t);
  const f = { bold: 'boldRoundedSystemFont', semibold: 'semiboldRoundedSystemFont', medium: 'mediumRoundedSystemFont' }[peso] || 'regularRoundedSystemFont';
  x.font = Font[f](tam); x.textColor = cor; x.lineLimit = 1; x.minimumScaleFactor = 0.6;
  return x;
}

// anéis concêntricos: um por verba (de fora para dentro), mostram quanto já foi usado
function aneis(verbas, lado) {
  const c = new DrawContext();
  c.size = new Size(lado, lado); c.opaque = false; c.respectScreenScale = true;
  const esp = lado * 0.13, cx = lado / 2, cy = lado / 2, ini = -Math.PI / 2;
  const arco = (r, de, ate, cor) => {
    const ponto = (ang) => new Point(cx + r * Math.cos(ang), cy + r * Math.sin(ang));
    const p = new Path(); const n = Math.max(2, Math.ceil((ate - de) / 0.04));
    p.addLines(Array.from({ length: n + 1 }, (_, i) => ponto(de + (ate - de) * i / n)));
    c.addPath(p); c.setStrokeColor(cor); c.setLineWidth(esp); c.strokePath();
    [de, ate].forEach((ang) => { const q = ponto(ang); c.setFillColor(cor); c.fillEllipse(new Rect(q.x - esp / 2, q.y - esp / 2, esp, esp)); });
  };
  verbas.forEach((v, i) => {
    const r = lado / 2 - esp / 2 - i * (esp + 2);
    if (r < esp) return;
    arco(r, ini, ini + 2 * Math.PI, new Color(COR.aneis[i], 0.2));
    const k = Math.max(0, Math.min(1, v.verba > 0 ? v.usado / v.verba : 0));
    if (k > 0.005) arco(r, ini, ini + 2 * Math.PI * k, new Color(COR.aneis[i]));
  });
  return c.getImage();
}

function blocoDisponivel(pai, d, grande) {
  const col = pai.addStack(); col.layoutVertically();
  const nome = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][d.mes - 1];
  texto(col, nome + (d.fechado ? ' · fechado' : ''), 12, COR.suave, 'semibold');
  col.addSpacer(2);
  texto(col, brl(d.disponivel, false), grande ? 38 : 30, d.disponivel < 0 ? COR.vermelho : COR.tinta, 'bold');
  texto(col, 'disponível no mês', 12, COR.suave, 'medium');
  col.addSpacer(grande ? 12 : 10);
  const sem = col.addStack(); sem.bottomAlignContent();
  texto(sem, brl(d.por_semana, false), grande ? 20 : 17, d.por_semana < 0 ? COR.vermelho : COR.indigo, 'semibold');
  sem.addSpacer(4);
  texto(sem, '/ semana', 12, COR.suave, 'medium');
}

function cartaoVerbas(pai, d, lado) {
  const v = d.verbas.slice(0, 3);
  const card = pai.addStack();
  card.backgroundColor = COR.vidro; card.cornerRadius = 16; card.setPadding(10, 10, 10, 12); card.centerAlignContent();
  if (!v.length) { texto(card, 'Sem verbas', 12, COR.suave, 'medium'); return; }
  const img = card.addImage(aneis(v, lado)); img.imageSize = new Size(lado, lado);
  card.addSpacer(8);
  const leg = card.addStack(); leg.layoutVertically();
  v.forEach((x, i) => {
    if (i) leg.addSpacer(lado > 70 ? 8 : 4);
    const l = leg.addStack(); l.centerAlignContent();
    texto(l, '●', 9, new Color(COR.aneis[i])); l.addSpacer(4);
    texto(l, x.nome, 12, COR.tinta, 'medium');
    texto(leg, brl(x.falta, false), lado > 70 ? 15 : 12, x.falta > 0 ? COR.tinta : COR.alerta, 'bold');
  });
}

function rodape(pai, d) {
  if (!d.antigo) return;
  pai.addSpacer(4);
  const h = new Date(d.quando);
  texto(pai, 'sem conexão · ' + String(h.getHours()).padStart(2, '0') + ':' + String(h.getMinutes()).padStart(2, '0'), 11, COR.alerta, 'medium');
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

  const g = new LinearGradient();
  g.colors = [COR.topo, COR.base]; g.locations = [0, 1];
  g.startPoint = new Point(0.3, 0); g.endPoint = new Point(0.7, 1);
  w.backgroundGradient = g;
  w.setPadding(16, 16, 16, 16);
  if (d.erro || d.vazio) {
    texto(w, 'Finanças', 13, COR.suave, 'semibold'); w.addSpacer(6);
    const t = w.addText(d.erro || 'Nenhum mês no app'); t.font = Font.mediumRoundedSystemFont(14); t.textColor = COR.tinta;
    return w;
  }

  if (fam === 'small') {
    blocoDisponivel(w, d, false);
  } else if (fam === 'medium') {
    const linha = w.addStack(); linha.centerAlignContent();
    blocoDisponivel(linha, d, false);
    linha.addSpacer();
    cartaoVerbas(linha, d, 62);
  } else {
    blocoDisponivel(w, d, true);
    w.addSpacer(20);
    cartaoVerbas(w, d, 96);
  }
  w.addSpacer();
  rodape(w, d);
  return w;
}

const widget = await montar();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
