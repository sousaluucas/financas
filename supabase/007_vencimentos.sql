-- Dia de vencimento das contas do Orçamento (opcional)
alter table orcamento add column if not exists dia_vencimento int check (dia_vencimento between 1 and 31);

-- Para o lembrete diário do Atalhos: devolve um texto com o que vence hoje e nos próximos dias
create or replace function contas_a_vencer(p_token text, p_dias int default 3) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_casa uuid; v_mes uuid; v_hoje int := extract(day from (now() at time zone 'America/Sao_Paulo'))::int;
  r record; v_txt text := '';
  v_ano int := extract(year from (now() at time zone 'America/Sao_Paulo'))::int;
  v_m int := extract(month from (now() at time zone 'America/Sao_Paulo'))::int;
begin
  select id into v_casa from casas where token_atalho = p_token;
  if v_casa is null then raise exception 'token inválido'; end if;
  select id into v_mes from meses where casa_id = v_casa and ano = v_ano and mes = v_m;
  if v_mes is null then return ''; end if;
  for r in
    select descricao, valor, dia_vencimento from orcamento
    where mes_id = v_mes and not pago and dia_vencimento is not null and dia_vencimento <= v_hoje + p_dias and valor > 0
    order by dia_vencimento, descricao
  loop
    v_txt := v_txt || case when r.dia_vencimento < v_hoje then 'Atrasada (dia ' || r.dia_vencimento || ')'
                           when r.dia_vencimento = v_hoje then 'Vence hoje'
                           when r.dia_vencimento = v_hoje + 1 then 'Amanhã'
                           else 'Dia ' || r.dia_vencimento end
             || ': ' || r.descricao || ' R$ ' || translate(to_char(r.valor, 'FM999,999,990.00'), ',.', '.,') || E'\n';
  end loop;
  return trim(trailing E'\n' from v_txt);
end $$;
grant execute on function contas_a_vencer(text, int) to anon, authenticated;
