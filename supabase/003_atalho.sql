-- Atalho do iPhone, versão 2:
-- * o atalho envia a compra duas vezes: primeiro como "revisar" (assim nada se perde se você ignorar o menu)
--   e depois com o que você escolheu, que atualiza a mesma compra;
-- * se a pessoa informada ainda não existe, ela é criada.
create or replace function registrar_compra(
  p_token text, p_texto text, p_modo text default 'revisar', p_parcelas int default null, p_pessoa text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_casa uuid; m text[]; v_final text; v_valor numeric; v_quando timestamptz; v_estab text;
  v_cartao uuid; v_cat uuid; v_pessoa uuid; v_id uuid; v_modo text := coalesce(nullif(p_modo, ''), 'revisar');
begin
  select id into v_casa from casas where token_atalho = p_token;
  if v_casa is null then raise exception 'token inválido'; end if;

  m := regexp_match(p_texto,
    'final (\d{4}) no valor de R\$ ?([\d.]+,\d{2}), dia (\d{2}/\d{2}/\d{4}) às (\d{2}:\d{2}), em (.+?)\s*,? foi aprovada');
  if m is null then
    insert into compras (casa_id, valor, quando, estabelecimento, modo, texto_original)
    values (v_casa, 0, now(), 'Notificação não reconhecida', 'revisar', p_texto)
    returning id into v_id;
    return json_build_object('ok', false, 'id', v_id, 'motivo', 'formato não reconhecido');
  end if;

  v_final := m[1];
  v_valor := replace(replace(m[2], '.', ''), ',', '.')::numeric;
  v_quando := to_timestamp(m[3] || ' ' || m[4], 'DD/MM/YYYY HH24:MI') at time zone 'America/Sao_Paulo';
  v_estab := trim(regexp_replace(m[5], '\s{2,}[A-Z]{3}$', ''));

  select id into v_cartao from cartoes where casa_id = v_casa and v_final = any(finais) limit 1;
  select categoria_id into v_cat from regras_categoria
    where casa_id = v_casa and upper(v_estab) like '%' || upper(padrao) || '%'
    order by length(padrao) desc limit 1;
  if nullif(trim(coalesce(p_pessoa, '')), '') is not null then
    select id into v_pessoa from pessoas where casa_id = v_casa and lower(nome) = lower(trim(p_pessoa)) limit 1;
    if v_pessoa is null then
      insert into pessoas (casa_id, nome) values (v_casa, trim(p_pessoa)) returning id into v_pessoa;
    end if;
  end if;

  insert into compras (casa_id, cartao_id, final, valor, quando, estabelecimento, categoria_id, modo, parcelas, pessoa_id, texto_original)
  values (v_casa, v_cartao, v_final, v_valor, v_quando, v_estab, v_cat, v_modo, nullif(p_parcelas, 0), v_pessoa, p_texto)
  on conflict (casa_id, final, valor, quando, estabelecimento) do update
    set modo = excluded.modo, parcelas = excluded.parcelas, pessoa_id = excluded.pessoa_id
    where excluded.modo <> 'revisar' and compras.mes_id is null
  returning id into v_id;

  return json_build_object('ok', true, 'id', v_id, 'valor', v_valor, 'estabelecimento', v_estab, 'modo', v_modo,
                           'cartao_encontrado', v_cartao is not null);
end $$;
grant execute on function registrar_compra(text, text, text, int, text) to anon, authenticated;
