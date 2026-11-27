-- Junta na casa principal (a que tem os lançamentos) quem acabou entrando numa casa vazia.
-- Só apaga casas que não têm nenhum lançamento.
do $$
declare
  v_principal uuid;
  r record;
begin
  select casa_id into v_principal from fixos group by casa_id order by count(*) desc limit 1;
  if v_principal is null then raise exception 'Não encontrei a casa com os dados.'; end if;

  for r in select m.user_id, m.casa_id from membros m where m.casa_id <> v_principal loop
    if exists (select 1 from fixos where casa_id = r.casa_id) or exists (select 1 from orcamento where casa_id = r.casa_id) then
      raise notice 'A casa % tem lançamentos e não foi mexida.', r.casa_id;
      continue;
    end if;
    delete from casas where id = r.casa_id;  -- apaga a casa vazia (e o que foi criado nela)
    insert into membros (casa_id, user_id, papel) values (v_principal, r.user_id, 'membro') on conflict do nothing;
    raise notice 'Usuário movido para a casa principal.';
  end loop;
end $$;
