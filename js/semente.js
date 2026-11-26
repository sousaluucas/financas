// Primeiro acesso: cria só a estrutura vazia (categorias padrão e o mês atual).
// Os dados pessoais (cartões, saldos, contas, devedores) NÃO ficam no código, que é público:
// eles entram pelo arquivo de dados iniciais rodado direto no Supabase.
import { sb } from './lib.js';

export async function semear(casa_id) {
  const cats = [
    ['Casa','#FEE2E2','#991B1B','Essencial'], ['Compras','#F1F5F9','#334155','Essencial'], ['Transporte','#EDE9FE','#5B21B6','Essencial'],
    ['Viagem','#FEF9C3','#854D0E','Não essencial'], ['Telefonia','#FFEDD5','#9A3412','Essencial'], ['Assinaturas','#DBEAFE','#1E40AF','Não essencial'],
    ['Academia','#FFE4E6','#9F1239','Não essencial'], ['Beleza','#FCE7F3','#9D174D','Não essencial'], ['Anuidade','#E5E7EB','#1F2937','Não essencial'],
    ['Investimento','#E0F2FE','#075985','Investimento'], ['Cartão','#E0E7FF','#3730A3','Cartão'], ['Conveniência','#CCFBF1','#115E59','Não essencial'],
    ['Alimentação','#FFEDD5','#C2410C','Não essencial'], ['Mercado','#DCFCE7','#166534','Essencial']
  ].map(([nome, cor_bg, cor_fg, tipo_padrao]) => ({ casa_id, nome, cor_bg, cor_fg, tipo_padrao }));
  const r1 = await sb.from('categorias').insert(cats);
  if (r1.error) throw r1.error;
  const hoje = new Date();
  const r2 = await sb.from('meses').insert({ casa_id, ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 });
  if (r2.error) throw r2.error;
}
