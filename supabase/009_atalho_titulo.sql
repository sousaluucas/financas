-- 009: atalho do C6, versão 3.
-- * leitura da notificação mais tolerante (o C6 muda o texto de vez em quando);
-- * devolve "titulo" pronto para o menu do atalho ("R$ 45,90 em PADARIA X"), mesmo quando não reconhece o texto;
-- * o segundo envio (com a escolha) atualiza a mesma compra pelo texto da notificação.
create or replace function registrar_compra(
  p_token text, p_texto text, p_modo text default 'revisar', p_parcelas int default null, p_pessoa text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_casa uuid; m text[]; v_final text; v_valor numeric; v_quando timestamptz; v_estab text; v_titulo text;
  v_cartao uuid; v_cat uuid; v_pessoa uuid; v_id uuid; v_modo text := coalesce(nullif(p_modo, ''), 'revisar');
  v_texto text := trim(regexp_replace(coalesce(p_texto, ''), '\s+', ' ', 'g'));
begin
  select id into v_casa from casas where token_atalho = p_token;
  if v_casa is null then raise exception 'token inválido'; end if;

  if v_texto = '' then
    return json_build_object('ok', false, 'titulo', 'O atalho não recebeu o texto da notificação');
  end if;

  m := regexp_match(v_texto, 'R\$\s?([\d.]+,\d{2})');
  if m is null then
    select id into v_id from compras where casa_id = v_casa and texto_original = v_texto limit 1;
    if v_id is null then
      insert into compras (casa_id, valor, quando, estabelecimento, modo, texto_original)
      values (v_casa, 0, now(), 'Notificação não reconhecida', 'revisar', v_texto) returning id into v_id;
    end if;
    return json_build_object('ok', false, 'id', v_id, 'motivo', 'formato não reconhecido',
                             'titulo', 'Não reconheci: ' || left(v_texto, 70));
  end if;
  v_valor := replace(replace(m[1], '.', ''), ',', '.')::numeric;

  v_final := (regexp_match(v_texto, 'final\s*(\d{4})'))[1];
  m := regexp_match(v_texto, 'dia (\d{2}/\d{2}/\d{4})(?:,? às (\d{2}:\d{2}))?');
  v_quando := case when m is null then date_trunc('minute', now())
                   else to_timestamp(m[1] || ' ' || coalesce(m[2], '00:00'), 'DD/MM/YYYY HH24:MI') at time zone 'America/Sao_Paulo' end;
  -- estabelecimento: o que vem depois do último " em " (até "foi aprovada", se houver)
  v_estab := (regexp_match(v_texto, '.*\sem\s+(.+?)\s*,?\s*(?:foi\s+)?(?:aprovad\w*.*)?\.?$', 'i'))[1];
  v_estab := trim(regexp_replace(coalesce(nullif(trim(v_estab), ''), 'Compra no cartão'), '\s{2,}[A-Z]{3}$', ''));
  v_titulo := 'R$ ' || translate(to_char(v_valor, 'FM999,999,990.00'), ',.', '.,') || ' em ' || v_estab;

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

  -- mesma notificação já recebida? atualiza (segundo envio, com a escolha do menu)
  select id into v_id from compras
   where casa_id = v_casa and (texto_original = v_texto
         or (final is not distinct from v_final and valor = v_valor and quando = v_quando and estabelecimento = v_estab))
   order by quando desc limit 1;
  if v_id is not null then
    if v_modo <> 'revisar' then
      update compras set modo = v_modo, parcelas = nullif(p_parcelas, 0), pessoa_id = v_pessoa
       where id = v_id and mes_id is null;
    end if;
  else
    insert into compras (casa_id, cartao_id, final, valor, quando, estabelecimento, categoria_id, modo, parcelas, pessoa_id, texto_original)
    values (v_casa, v_cartao, v_final, v_valor, v_quando, v_estab, v_cat, v_modo, nullif(p_parcelas, 0), v_pessoa, v_texto)
    returning id into v_id;
  end if;

  return json_build_object('ok', true, 'id', v_id, 'valor', v_valor, 'estabelecimento', v_estab, 'modo', v_modo,
                           'titulo', v_titulo, 'cartao_encontrado', v_cartao is not null);
end $$;
grant execute on function registrar_compra(text, text, text, int, text) to anon, authenticated;
