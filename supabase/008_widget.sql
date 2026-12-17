-- 008: resumo para o widget do iPhone (Scriptable), usando o token da casa.
-- Mesmas contas do app (js/calc.js): disponível, por semana e verbas do mês mais recente.
create or replace function resumo_widget(p_token text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_casa uuid; m meses%rowtype;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_fixo numeric; v_disp numeric; v_semanas int;
begin
  select id into v_casa from casas where token_atalho = p_token;
  if v_casa is null then raise exception 'token inválido'; end if;
  select * into m from meses where casa_id = v_casa order by ano desc, mes desc limit 1;
  if m.id is null then return json_build_object('vazio', true); end if;

  -- o que falta lançar no Cartão fixo (verba: o que falta da verba)
  select coalesce(sum(case when f.verba then greatest(0, f.valor - coalesce(a.usado, 0))
                           when f.lancado then 0 else f.valor end), 0)
    into v_fixo
    from fixos f left join (select fixo_id, sum(valor) usado from abastecimentos group by fixo_id) a on a.fixo_id = f.id
   where f.mes_id = m.id;

  v_disp :=
      coalesce((select sum(valor) from saldos where mes_id = m.id), 0)
    + coalesce((select sum(valor) from ganhos where mes_id = m.id and not recebido), 0)
    + coalesce((select sum(valor) from devedores where mes_id = m.id and not pago), 0)
    - coalesce((select sum(case
          when o.auto = 'fixo' then v_fixo
          when o.auto = 'fatura' and not o.valor_manual then coalesce((
            select sum(c.valor) from compras c
             where c.casa_id = v_casa and c.cartao_id = o.cartao_id and not c.estornada and c.modo <> 'ignorar'
               and (c.mes_id = m.id or c.mes_id is null)), 0)
          else o.valor end)
        from orcamento o where o.mes_id = m.id and not o.pago), 0);

  v_semanas := greatest(1, ceil(((date_trunc('month', v_hoje) + interval '1 month - 1 day')::date - v_hoje + 1) / 7.0)::int);

  return json_build_object(
    'mes', m.mes, 'ano', m.ano, 'fechado', m.fechado,
    'disponivel', round(v_disp, 2), 'semanas', v_semanas, 'por_semana', round(v_disp / v_semanas, 2),
    'verbas', coalesce((select json_agg(json_build_object('nome', f.descricao, 'verba', f.valor,
                 'usado', coalesce(a.usado, 0), 'falta', greatest(0, f.valor - coalesce(a.usado, 0))) order by f.valor desc)
               from fixos f left join (select fixo_id, sum(valor) usado from abastecimentos group by fixo_id) a on a.fixo_id = f.id
              where f.mes_id = m.id and f.verba), '[]'::json));
end $$;
grant execute on function resumo_widget(text) to anon, authenticated;
