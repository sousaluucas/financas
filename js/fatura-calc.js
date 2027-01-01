// Análise da fatura do cartão (módulo "Fatura"). Funções puras: não acessam o banco nem a tela.
// Regras de negócio (ver CLAUDE.md): pagamento da fatura anterior fica fora; parcelado fica fora;
// estorno cancela a compra ou tarifa de mesmo valor no mesmo cartão; combustível só vira ofensor acima do limite.

export const PARCELA_UNICA = 'Única';

// Grupos que aparecem no acompanhamento mês a mês
export const GRUPOS_ACOMPANHADOS = ['Combustível', 'Recarga', 'PicknPay', 'Sodexo', 'Supermercado', 'Restaurantes', 'Uber', 'Apps de comida'];

// Ponto de partida: trechos do nome do estabelecimento → grupo. A casa pode editar depois.
export const REGRAS_INICIAIS = [
  ['SHELL', 'Combustível'], ['PREMMIA', 'Combustível'], ['PETROBRAS', 'Combustível'], ['POSTO', 'Combustível'],
  ['TUPINAMBA', 'Recarga'], ['MULTCHARGE', 'Recarga'], ['RECARGA', 'Recarga'],
  ['PICKNPAY', 'PicknPay'], ['SODEXO', 'Sodexo'], ['UBER', 'Uber'],
  ['KEETA', 'Apps de comida'], ['IFOOD', 'Apps de comida'], ['IFD*', 'Apps de comida'], ['99FOOD', 'Apps de comida'],
  ['SHOPPER', 'Supermercado'], ['GRACA MIX', 'Supermercado'], ['ZIGFUNTECH', 'Supermercado'], ['MERCADO VIOLETA', 'Supermercado'],
  ['FOODTOSAVE', 'Supermercado'], ['EXPRESSA OFERTA', 'Supermercado'], ['SUPERMERCADOS', 'Supermercado'], ['LINDT', 'Supermercado'],
  ['PASTORINHO', 'Supermercado'],
  ['MOCOTO', 'Restaurantes'], ['SUBTIETEX', 'Restaurantes'], ['BONAFIMPEDRETTI', 'Restaurantes'], ['JR CAMPOS', 'Restaurantes'],
  ['VCP COFFEE', 'Restaurantes'], ['SORELLE', 'Restaurantes'], ['PECORINO', 'Restaurantes'], ['BGR HOUSE', 'Restaurantes'],
  ['CHURRASQUINHOS', 'Restaurantes'], ['LANCHONETE BOSSA NOVA', 'Restaurantes'],
  ['ANTHROPIC', 'Assinaturas'], ['APPLE.COM', 'Assinaturas'], ['NET PGTO', 'Assinaturas'], ['WELLHUB', 'Assinaturas'],
  ['CLUBE LATAM', 'Assinaturas'], ['CLUBELIVELO', 'Assinaturas'], ['DISNEY', 'Assinaturas'], ['HELPHBOMAX', 'Assinaturas'],
  ['MERCADOLIVRE', 'Compras online'], ['NETSHOES', 'Compras online'], ['CENTAURO', 'Compras online'],
  ['FILA BR', 'Compras online'], ['TIKTOK', 'Compras online'],
  ['NFS', 'NFS'], ['NATURA', 'Natura'], ['ADIDAS', 'Vestuário'], ['CONSTANCE', 'Vestuário'],
];

// "restaurante" e "Restaurantes" são a mesma categoria. A chave ignora maiúsculas, acento, espaços e o "s" do plural.
const chaveGrupo = (nome) => {
  const s = String(nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return s.length >= 4 && s.endsWith('s') ? s.slice(0, -1) : s;
};
// Nomes certos: os da lista inicial e os do acompanhamento
const CANONICOS = new Map([...REGRAS_INICIAIS.map(([, g]) => g), ...GRUPOS_ACOMPANHADOS].map((g) => [chaveGrupo(g), g]));

// Nome certo de uma categoria digitada ou salva: o da lista inicial, senão o que já existe, senão o próprio texto
export function nomeDeGrupo(texto, existentes = []) {
  const t = String(texto ?? '').trim();
  const k = chaveGrupo(t);
  return CANONICOS.get(k) || existentes.find((e) => chaveGrupo(e) === k) || t;
}

const arred = (x) => Math.round((Number(x) || 0) * 100) / 100;
const somar = (arr) => arred(arr.reduce((s, x) => s + x, 0));
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

// ---------- leitura do CSV do C6 (separado por ponto e vírgula) ----------
function separarCampos(linha) {
  const campos = [];
  let atual = '';
  let entreAspas = false;
  for (const ch of linha) {
    if (ch === '"') { entreAspas = !entreAspas; continue; }
    if (ch === ';' && !entreAspas) { campos.push(atual); atual = ''; } else atual += ch;
  }
  campos.push(atual);
  return campos;
}

export function lerCsv(texto) {
  const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!linhas.length) return [];
  const cabecalho = separarCampos(linhas[0]).map((c) => c.trim());
  return linhas.slice(1).map((linha) => {
    const campos = separarCampos(linha);
    const registro = {};
    cabecalho.forEach((nome, i) => { registro[nome] = (campos[i] ?? '').trim(); });
    return registro;
  });
}

// Converte as linhas do CSV em lançamentos. Valor vem com ponto decimal ("504.90").
export function paraLancamentos(registros) {
  return registros.map((r) => {
    const [dia, mes, ano] = (r['Data de Compra'] || '').split('/');
    return {
      data: ano && mes && dia ? `${ano}-${mes}-${dia}` : null,
      final: r['Final do Cartão'] || '',
      titular: r['Nome no Cartão'] || '',
      descricao: (r['Descrição'] || '').replace(/\s+/g, ' ').trim(),
      parcela: r['Parcela'] || PARCELA_UNICA,
      valor: Number(String(r['Valor (em R$)'] || '').replace(',', '.')),
    };
  }).filter((l) => l.data && Number.isFinite(l.valor));
}

// "Fatura_2026-12-05.csv" ou "Fatura_05-12-2026.zip" → "2026-12-05" (data de vencimento)
export function vencimentoDoNome(nome) {
  const iso = String(nome).match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = String(nome).match(/(\d{2})-(\d{2})-(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

// Mês das compras da fatura: é o mês anterior ao vencimento (a fatura que vence em janeiro traz as compras de dezembro).
// Devolve "AAAA-MM".
export function mesDeReferencia(vencimento) {
  const [a, m] = String(vencimento).slice(0, 10).split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Mês "AAAA-MM" deslocado em meses (delta = -1 é o mês anterior)
export function mesVizinho(ref, delta) {
  const [a, m] = String(ref).split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// ---------- grupo de cada lançamento ----------
// Nome do estabelecimento sem a parte que o banco põe antes do "*" (EC *SHELLBOX → SHELLBOX)
export function nomeEstabelecimento(descricao) {
  let s = norm(descricao).replace(/#\S+/g, '').replace(/^\d+\s*-\s*/, '').trim();
  if (s.includes('*')) {
    const [antes, ...resto] = s.split('*');
    const depois = resto.join('*').trim();
    s = antes.trim().length > 3 || !depois ? antes.trim() : depois;
  }
  // tira códigos do fim (ex.: 2C4HM9) para que o mesmo estabelecimento caia no mesmo grupo
  s = s.split(' ').filter((t) => !(t.length >= 5 && /\d/.test(t) && /[A-Z]/.test(t))).join(' ');
  return s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

// Trecho mais específico vence. Sem regra, o grupo é o próprio nome do estabelecimento.
export function grupoDe(descricao, regras) {
  const d = norm(descricao);
  const achou = [...regras]
    .sort((a, b) => norm(b.padrao).length - norm(a.padrao).length)
    .find((r) => r.padrao && d.includes(norm(r.padrao)));
  return achou ? achou.grupo : nomeEstabelecimento(descricao);
}

// Trecho que a regra guarda quando a casa troca a categoria de um lançamento: o nome do estabelecimento,
// sem o prefixo do processador (EC *, MLP*) e sem códigos do fim. É sempre um trecho do texto original,
// então a regra volta a valer nas próximas faturas.
const ehCodigo = (t) => t.length >= 5 && /\d/.test(t) && /[A-Z]/.test(t);
export function chaveDaRegra(descricao) {
  let s = norm(descricao);
  const i = s.indexOf('*');
  if (i > 0 && i <= 3 && s.slice(i + 1).trim()) s = s.slice(i + 1).trim();
  const tokens = s.split(' ');
  while (tokens.length > 1 && ehCodigo(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(' ');
}

export const ehParcelado = (l) => !!l.parcela && l.parcela !== PARCELA_UNICA;

function agrupar(itens, total) {
  const mapa = new Map();
  itens.forEach((l) => {
    const g = mapa.get(l.grupo) || { nome: l.grupo, total: 0, itens: [] };
    g.total += l.valor;
    g.itens.push(l);
    mapa.set(l.grupo, g);
  });
  return [...mapa.values()]
    .map((g) => ({
      nome: g.nome,
      total: somar(g.itens.map((l) => l.valor)),
      pct: total > 0 ? somar(g.itens.map((l) => l.valor)) / total : 0,
      itens: [...g.itens].sort((a, b) => b.valor - a.valor),
    }))
    .sort((a, b) => b.total - a.total);
}

// ---------- análise de uma fatura ----------
// opções: regras [{padrao, grupo}], limite (combustível). Todos os cartões da fatura entram.
export function classificar(lancamentos, opcoes = {}) {
  const regras = opcoes.regras || [];
  const limite = Number(opcoes.limite) || 400;

  const pagamentos = lancamentos.filter((l) => l.valor < 0 && norm(l.descricao).includes('PAGAMENTO'));
  const restante = lancamentos.filter((l) => !pagamentos.includes(l));

  // estorno: uma linha negativa cancela uma positiva de mesmo valor no mesmo cartão
  const usados = new Set();
  const pares = [];
  restante.filter((l) => l.valor < 0).forEach((neg) => {
    const par = restante.find((p) => p.valor > 0 && !usados.has(p) && p.final === neg.final && Math.abs(p.valor + neg.valor) < 0.005);
    if (par) { usados.add(par); usados.add(neg); pares.push({ compra: par, estorno: neg }); }
  });
  const ativos = restante.filter((l) => !usados.has(l));

  const parcelados = ativos.filter(ehParcelado);
  // grafias diferentes da mesma categoria viram uma só, com o nome certo (ver nomeDeGrupo)
  const brutos = ativos
    .filter((l) => !ehParcelado(l))
    .map((l) => ({ ...l, grupo: grupoDe(l.descricao, regras) }));
  const porChave = new Map();
  brutos.forEach((l) => {
    const k = chaveGrupo(l.grupo);
    const cont = porChave.get(k) || new Map();
    cont.set(l.grupo, (cont.get(l.grupo) || 0) + 1);
    porChave.set(k, cont);
  });
  const nomeFinal = (k) => CANONICOS.get(k) || [...porChave.get(k).entries()].sort((a, b) => b[1] - a[1])[0][0];
  const incluidos = brutos.map((l) => ({ ...l, grupo: nomeFinal(chaveGrupo(l.grupo)) }));

  const total = somar(incluidos.map((l) => l.valor));
  const grupos = agrupar(incluidos, total);
  const combustivelTotal = grupos.find((g) => g.nome === 'Combustível')?.total || 0;
  // combustível é custo planejado: só vira ofensor se passar do limite
  const candidatos = grupos.filter((g) => g.nome !== 'Combustível' || g.total > limite);

  return {
    total,
    incluidos,
    grupos,
    top5Grupos: grupos.slice(0, 5),
    top5Lancamentos: incluidos.filter((l) => l.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 5),
    ofensor: candidatos[0] || null,
    combustivel: { total: combustivelTotal, limite, excesso: arred(Math.max(0, combustivelTotal - limite)) },
    parcelados,
    parceladosTotal: somar(parcelados.map((l) => l.valor)),
    pares,
    pagamentos,
  };
}

// Valor de cada grupo acompanhado, no mês atual e no anterior
export function acompanhar(atual, anterior) {
  const valorDe = (res, nome) => (res ? res.grupos.find((g) => g.nome === nome)?.total || 0 : 0);
  return GRUPOS_ACOMPANHADOS.map((nome) => {
    const valor = valorDe(atual, nome);
    const antes = anterior ? valorDe(anterior, nome) : null;
    return { nome, valor, anterior: antes, delta: antes === null ? null : arred(valor - antes) };
  });
}
