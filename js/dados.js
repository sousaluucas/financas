// Carrega e grava os dados no Supabase. As telas leem de `estado` e chamam as funções de gravação.
import { sb, useState, useEffect } from './lib.js';

const TABELAS_MES = ['saldos', 'ganhos', 'orcamento', 'fixos', 'devedores'];
const vazio = () => ({ casa: null, mes: null, meses: [], cartoes: [], categorias: [], pessoas: [], regras_categoria: [],
  saldos: [], ganhos: [], orcamento: [], fixos: [], abastecimentos: [], devedores: [], compras: [], pronto: false, erro: null });

export let estado = vazio();
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((f) => f({ ...estado }));
export function useDados() {
  const [d, setD] = useState(estado);
  useEffect(() => { ouvintes.add(setD); return () => ouvintes.delete(setD); }, []);
  return d;
}

// mensagem curta no rodapé
let avisoTimer;
export const avisos = { texto: null, ouvinte: null };
export function aviso(texto) {
  avisos.texto = texto; avisos.ouvinte && avisos.ouvinte(texto);
  clearTimeout(avisoTimer);
  avisoTimer = setTimeout(() => { avisos.texto = null; avisos.ouvinte && avisos.ouvinte(null); }, 3500);
}
const falhou = (e) => { console.error(e); aviso('Não consegui salvar. Confira a internet e tente de novo.'); };

async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

export async function carregar(mesId) {
  try {
    const casaId = await q(sb.rpc('entrar_ou_criar_casa'));
    const casa = (await q(sb.from('casas').select('*').eq('id', casaId)))[0];
    let meses = await q(sb.from('meses').select('*').order('ano', { ascending: false }).order('mes', { ascending: false }));
    if (!meses.length) {
      const { semear } = await import('./semente.js');
      await semear(casaId);
      meses = await q(sb.from('meses').select('*').order('ano', { ascending: false }).order('mes', { ascending: false }));
    }
    const mes = meses.find((m) => m.id === mesId) || meses[0];
    const [cartoes, categorias, pessoas, regras_categoria] = await Promise.all([
      q(sb.from('cartoes').select('*').order('ordem')),
      q(sb.from('categorias').select('*').order('nome')),
      q(sb.from('pessoas').select('*').order('nome')),
      q(sb.from('regras_categoria').select('*'))
    ]);
    const porMes = await Promise.all(TABELAS_MES.map((t) => q(sb.from(t).select('*').eq('mes_id', mes.id))));
    const fixoIds = porMes[3].map((f) => f.id);
    const abastecimentos = fixoIds.length ? await q(sb.from('abastecimentos').select('*').in('fixo_id', fixoIds).order('data')) : [];
    const compras = await q(sb.from('compras').select('*').or(`mes_id.eq.${mes.id},mes_id.is.null`).order('quando', { ascending: false }));
    estado = { casa, mes, meses, cartoes, categorias, pessoas, regras_categoria, abastecimentos, compras, pronto: true, erro: null };
    TABELAS_MES.forEach((t, i) => { estado[t] = porMes[i]; });
    avisar();
    const { processarNovas } = await import('./compras.js');
    await processarNovas();
  } catch (e) {
    console.error(e);
    estado = { ...vazio(), erro: e.message || String(e) };
    avisar();
  }
}

// ---------- Gravação (atualiza a tela na hora e salva em seguida) ----------
// Mês fechado: nada do mês pode ser alterado até reabrir
const DO_MES = [...TABELAS_MES, 'abastecimentos', 'compras'];
function travado(tabela) {
  if (estado.mes && estado.mes.fechado && DO_MES.includes(tabela)) {
    aviso('Este mês está fechado. Para editar, toque em Reabrir no Início.');
    return true;
  }
  return false;
}

export async function definirFechado(fechado) {
  const { error } = await sb.from('meses').update({ fechado }).eq('id', estado.mes.id);
  if (error) { falhou(error); return; }
  estado.mes = { ...estado.mes, fechado };
  estado.meses = estado.meses.map((m) => (m.id === estado.mes.id ? estado.mes : m));
  avisar();
  aviso(fechado ? 'Mês fechado.' : 'Mês reaberto.');
}

export async function atualizar(tabela, id, patch) {
  if (travado(tabela)) { avisar(); return; }
  estado[tabela] = estado[tabela].map((r) => (r.id === id ? { ...r, ...patch } : r));
  avisar();
  const { error } = await sb.from(tabela).update(patch).eq('id', id);
  if (error) falhou(error);
}

export async function inserir(tabela, linha) {
  if (travado(tabela)) return null;
  const base = { casa_id: estado.casa.id };
  if (TABELAS_MES.includes(tabela)) base.mes_id = estado.mes.id;
  const { data, error } = await sb.from(tabela).insert({ ...base, ...linha }).select().single();
  if (error) { falhou(error); return null; }
  estado[tabela] = [...estado[tabela], data];
  avisar();
  return data;
}

export async function remover(tabela, id) {
  if (travado(tabela)) return;
  estado[tabela] = estado[tabela].filter((r) => r.id !== id);
  avisar();
  const { error } = await sb.from(tabela).delete().eq('id', id);
  if (error) falhou(error);
}

// recarrega quando o app volta para a frente (ex.: a Patrícia mudou algo no celular dela)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && estado.pronto) carregar(estado.mes && estado.mes.id);
});
