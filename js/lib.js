import { h, render } from 'https://esm.sh/preact@10.24.3';
import { useState, useEffect, useMemo, useRef, useCallback } from 'https://esm.sh/preact@10.24.3/hooks';
import htm from 'https://esm.sh/htm@3.1.1';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

export const html = htm.bind(h);
export { render, useState, useEffect, useMemo, useRef, useCallback };

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

// ---------- Formatação ----------
export const brl = (n) => {
  const v = Number(n) || 0;
  const s = Math.abs(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < -0.004 ? '−' : '') + 'R$ ' + s;
};
// aceita "1.234,56", "R$ 1234,5", "1234.56"
export const num = (s) => {
  if (typeof s === 'number') return s;
  let t = String(s || '').replace(/[^\d,.-]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(t);
  return isNaN(n) ? 0 : Math.round(n * 100) / 100;
};
export const soma = (arr, f = (x) => x) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
export const NOMES_MES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
export const MES_CURTO = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];

// Paleta das etiquetas (fundo claro + texto escuro do mesmo tom)
export const CORES = [
  ['Vermelho','#FEE2E2','#991B1B'],['Laranja','#FFEDD5','#9A3412'],['Amarelo','#FEF9C3','#854D0E'],['Âmbar','#FEF3C7','#92400E'],
  ['Verde','#DCFCE7','#166534'],['Turquesa','#CCFBF1','#115E59'],['Azul-claro','#E0F2FE','#075985'],['Azul','#DBEAFE','#1E40AF'],
  ['Índigo','#E0E7FF','#3730A3'],['Roxo','#F3E8FF','#6B21A8'],['Violeta','#EDE9FE','#5B21B6'],['Rosa','#FCE7F3','#9D174D'],
  ['Framboesa','#FFE4E6','#9F1239'],['Cinza','#F1F5F9','#334155'],['Grafite','#E2E8F0','#1E293B']
];
export const TIPO_COR = {
  'Essencial': ['#DCFCE7','#166534'], 'Não essencial': ['#FEF3C7','#92400E'],
  'Investimento': ['#E0F2FE','#075985'], 'Cartão': ['#E0E7FF','#3730A3']
};
export const PAGTO_COR = {
  'Assinatura': ['#FFE4E6','#9F1239'], 'Recorrente': ['#FFEDD5','#9A3412'], 'Parcelado próprio': ['#FEF3C7','#92400E'],
  'Parcelado terceiros': ['#DCFCE7','#166534'], 'Doação': ['#F3E8FF','#6B21A8']
};

export const Tag = ({ t, bg = '#F1F5F9', fg = '#334155' }) =>
  html`<span class="tag" style=${{ background: bg, color: fg }}>${t}</span>`;
