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
  topo: new Color('#FFFFFF'), base: new Color('#EEF0FF'),
  tinta: new Color('#15181D'), suave: new Color('#6B7280'),
  verde: new Color('#15803D'), vermelho: new Color('#DC2626'),
  indigo: new Color('#4F46E5'), indigoEscuro: new Color('#3730A3'), pilula: new Color('#E0E7FF'),
  trilho: new Color('#E4E7EC'), alerta: new Color('#B45309'),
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
  const f = { bold: 'boldRoundedSystemFont', semibold: 'semiboldRoundedSystemFont', medium: 'mediumRoundedSystemFont' }[peso] || 'regularRoundedSystemFont';
  x.font = Font[f](tam); x.textColor = cor; x.lineLimit = 1; x.minimumScaleFactor = 0.6;
  return x;
}

function icone(pai, nome, tam, cor) {
  const i = pai.addImage(SFSymbol.named(nome).image);
  i.imageSize = new Size(tam, tam); i.tintColor = cor;
  return i;
}

// anel de progresso (verba usada), desenhado como imagem
function anel(parte, lado, cor) {
  const c = new DrawContext();
  c.size = new Size(lado, lado); c.opaque = false; c.respectScreenScale = true;
  const esp = lado * 0.11, r = (lado - esp) / 2, cx = lado / 2, cy = lado / 2;
  const ponto = (ang) => new Point(cx + r * Math.cos(ang), cy + r * Math.sin(ang));
  const arco = (de, ate, cr) => {
    const p = new Path(); const n = Math.max(2, Math.ceil((ate - de) / 0.05));
    p.addLines(Array.from({ length: n + 1 }, (_, i) => ponto(de + (ate - de) * i / n)));
    c.addPath(p); c.setStrokeColor(cr); c.setLineWidth(esp); c.strokePath();
    [de, ate].forEach((a) => { const q = ponto(a); c.setFillColor(cr); c.fillEllipse(new Rect(q.x - esp / 2, q.y - esp / 2, esp, esp)); });
  };
  const ini = -Math.PI / 2;
  arco(ini, ini + 2 * Math.PI, COR.trilho);
  const k = Math.max(0, Math.min(1, parte));
  if (k > 0.005) arco(ini, ini + 2 * Math.PI * k, cor);
  return c.getImage();
}

function pilula(pai, d) {
  const p = pai.addStack();
  p.backgroundColor = COR.pilula; p.cornerRadius = 10; p.setPadding(5, 9, 5, 9); p.centerAlignContent();
  icone(p, 'calendar', 11, COR.indigoEscuro); p.addSpacer(5);
  texto(p, brl(d.por_semana, false) + ' / semana', 13, COR.indigoEscuro, 'semibold');
}

function blocoDisponivel(pai, d, grande) {
  const col = pai.addStack(); col.layoutVertically();
  const cab = col.addStack(); cab.centerAlignContent();
  icone(cab, 'wallet.pass.fill', 13, COR.indigo); cab.addSpacer(5);
  const nome = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'][d.mes - 1];
  texto(cab, nome + (d.fechado ? ' · fechado' : ''), 13, COR.suave, 'semibold');
  col.addSpacer(grande ? 12 : 8);
  texto(col, brl(d.disponivel, false), grande ? 40 : 30, d.disponivel < 0 ? COR.vermelho : COR.verde, 'bold');
  texto(col, 'disponível no mês', 12, COR.suave, 'medium');
  col.addSpacer(grande ? 12 : 8);
  pilula(col, d);
  col.addSpacer(4);
  texto(col, d.semanas + (d.semanas === 1 ? ' semana restante' : ' semanas restantes'), 11, COR.suave, 'medium');
}

function verbaAnel(pai, v, lado) {
  const col = pai.addStack(); col.layoutVertically(); col.centerAlignContent();
  const z = col.addStack(); z.size = new Size(lado, lado);
  z.backgroundImage = anel(v.verba > 0 ? v.usado / v.verba : 0, lado, v.falta > 0 ? COR.indigo : COR.alerta);
  z.centerAlignContent();
  const meio = z.addStack(); meio.layoutVertically();
  const t = texto(meio, brl(v.falta, false).replace('R$ ', ''), lado > 60 ? 15 : 13, COR.tinta, 'bold'); t.centerAlignText();
  const f = texto(meio, 'falta', 10, COR.suave, 'medium'); f.centerAlignText();
  col.addSpacer(5);
  const linha = col.addStack(); linha.size = new Size(lado + 8, 0);
  const n = texto(linha, v.nome, 12, COR.tinta, 'semibold'); n.centerAlignText();
}

function blocoVerbas(pai, d, lado, espaco) {
  const linha = pai.addStack(); linha.centerAlignContent();
  if (!d.verbas.length) { texto(linha, 'Sem verbas no mês', 12, COR.suave); return; }
  d.verbas.slice(0, 3).forEach((v, i) => { if (i) linha.addSpacer(espaco); verbaAnel(linha, v, lado); });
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
  g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1);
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
    blocoVerbas(linha, d, 58, 10);
  } else {
    blocoDisponivel(w, d, true);
    w.addSpacer(20);
    texto(w, 'Verbas do mês', 13, COR.suave, 'semibold');
    w.addSpacer(10);
    blocoVerbas(w, d, 76, 22);
  }
  w.addSpacer();
  rodape(w, d);
  return w;
}

const widget = await montar();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
