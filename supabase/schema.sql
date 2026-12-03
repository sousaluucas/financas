-- =====================================================================
-- App de Finanças — estrutura do banco (Supabase / Postgres)
-- Rode este arquivo inteiro uma vez no SQL Editor do Supabase.
-- Todas as tabelas pertencem a uma "casa" (household) e só os membros
-- dessa casa conseguem ler e escrever (Row Level Security).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Casa e membros ----------
create table if not exists casas (
  id uuid primary key default gen_random_uuid(),
  nome text not null default 'Casa',
  token_atalho text not null default encode(gen_random_bytes(24), 'hex'), -- usado pelo Atalhos do iPhone
  criado_em timestamptz not null default now()
);

create table if not exists membros (
  casa_id uuid not null references casas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null default 'membro' check (papel in ('dono','membro')),
  primary key (casa_id, user_id)
);

create table if not exists convites (
  casa_id uuid not null references casas(id) on delete cascade,
  email text not null,
  criado_em timestamptz not null default now(),
  primary key (casa_id, email)
);

-- casas das quais o usuário logado faz parte
create or replace function minhas_casas() returns setof uuid
language sql stable security definer set search_path = public as $$
  select casa_id from membros where user_id = auth.uid()
$$;

-- ---------- Cadastros ----------
create table if not exists cartoes (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  nome text not null,
  finais text[] not null default '{}',      -- finais que aparecem na notificação (físico e virtual)
  dia_fechamento int,                        -- dia em que a fatura fecha
  cor_bg text not null default '#E2E8F0',
  cor_fg text not null default '#1E293B',
  ordem int not null default 0
);

create table if not exists categorias (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  nome text not null,
  cor_bg text not null default '#F1F5F9',
  cor_fg text not null default '#334155',
  tipo_padrao text not null default 'Essencial'
    check (tipo_padrao in ('Essencial','Não essencial','Investimento','Cartão')),
  unique (casa_id, nome)
);

create table if not exists pessoas (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  nome text not null,
  cor_bg text not null default '#F1F5F9',
  cor_fg text not null default '#334155',
  unique (casa_id, nome)
);

-- estabelecimento -> categoria (aprendido quando você classifica uma compra)
create table if not exists regras_categoria (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  padrao text not null,                       -- trecho do nome do estabelecimento, ex.: PICKNPAY
  categoria_id uuid not null references categorias(id) on delete cascade,
  unique (casa_id, padrao)
);

-- ---------- Mês ----------
create table if not exists meses (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  ano int not null,
  mes int not null check (mes between 1 and 12),
  criado_em timestamptz not null default now(),
  unique (casa_id, ano, mes)
);

-- Tabela 5: saldo em conta (editado à mão)
create table if not exists saldos (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  nome text not null,
  valor numeric(12,2) not null default 0,
  ordem int not null default 0
);

-- Tabela 4: ganhos (a linha "Devedores" é calculada, não fica aqui)
create table if not exists ganhos (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  descricao text not null,
  valor numeric(12,2) not null default 0,
  recebido boolean not null default false,
  ordem int not null default 0
);

-- Tabela 3: orçamento (contas do mês)
-- auto = 'fatura'  -> valor vem das compras capturadas do cartao_id (pode ser sobrescrito à mão)
-- auto = 'fixo'    -> valor = soma do que falta lançar no Cartão fixo
create table if not exists orcamento (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  descricao text not null,
  categoria_id uuid references categorias(id) on delete set null,
  tipo text not null default 'Essencial'
    check (tipo in ('Essencial','Não essencial','Investimento','Cartão')),
  valor numeric(12,2) not null default 0,
  valor_manual boolean not null default false,
  pago boolean not null default false,
  repete boolean not null default true,
  auto text check (auto in ('fatura','fixo')),
  cartao_id uuid references cartoes(id) on delete set null
);

-- Tabela 2: cartão fixo
create table if not exists fixos (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  cartao_id uuid references cartoes(id) on delete set null,
  descricao text not null,
  tipo_pagamento text not null default 'Recorrente'
    check (tipo_pagamento in ('Assinatura','Recorrente','Parcelado próprio','Parcelado terceiros','Doação')),
  categoria_id uuid references categorias(id) on delete set null,
  essencial boolean not null default true,
  valor numeric(12,2) not null default 0,     -- valor da parcela/mensalidade; na verba é o valor da verba
  parcela_atual int,
  parcelas_total int,
  lancado boolean not null default false,
  verba boolean not null default false        -- ex.: Gasolina: R$ 1.000 abatidos a cada abastecimento
);

create table if not exists abastecimentos (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  fixo_id uuid not null references fixos(id) on delete cascade,
  data date not null default current_date,
  valor numeric(12,2) not null,
  compra_id uuid
);

-- Tabela 1: devedores
-- fixo_id liga uma compra dividida (ex.: Formula 1) às partes dos amigos
create table if not exists devedores (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  mes_id uuid not null references meses(id) on delete cascade,
  pessoa_id uuid references pessoas(id) on delete set null,
  descricao text not null,
  valor numeric(12,2) not null default 0,
  pago boolean not null default false,
  recorrencia text not null default 'avulso' check (recorrencia in ('mensal','parcelado','avulso')),
  parcela_atual int,
  parcelas_total int,
  fixo_id uuid references fixos(id) on delete set null
);

-- Compras capturadas (Atalhos do iPhone) ou importadas da fatura
create table if not exists compras (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  mes_id uuid references meses(id) on delete set null,
  cartao_id uuid references cartoes(id) on delete set null,
  final text,
  valor numeric(12,2) not null,
  quando timestamptz not null,
  estabelecimento text not null,
  categoria_id uuid references categorias(id) on delete set null,
  modo text not null default 'a_vista'
    check (modo in ('a_vista','parcelado','terceiro','dividida','ignorar','revisar')),
  parcelas int,
  pessoa_id uuid references pessoas(id) on delete set null,
  fixo_id uuid references fixos(id) on delete set null,   -- quando bateu com um item do Cartão fixo
  estornada boolean not null default false,
  texto_original text,
  criado_em timestamptz not null default now(),
  unique (casa_id, final, valor, quando, estabelecimento)  -- evita duplicar a mesma notificação
);

-- ---------- Segurança: cada casa só enxerga o que é dela ----------
do $$
declare t text;
begin
  foreach t in array array['cartoes','categorias','pessoas','regras_categoria','meses','saldos','ganhos',
                           'orcamento','fixos','abastecimentos','devedores','compras','convites'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists casa_rw on %I', t);
    execute format('create policy casa_rw on %I for all using (casa_id in (select minhas_casas())) with check (casa_id in (select minhas_casas()))', t);
  end loop;
end $$;

alter table casas enable row level security;
drop policy if exists casa_ver on casas;
create policy casa_ver on casas for select using (id in (select minhas_casas()));
drop policy if exists casa_editar on casas;
create policy casa_editar on casas for update using (id in (select minhas_casas()));

alter table membros enable row level security;
drop policy if exists membros_ver on membros;
create policy membros_ver on membros for select using (casa_id in (select minhas_casas()));

-- ---------- Primeiro acesso: cria a casa ou entra pelo convite ----------
create or replace function entrar_ou_criar_casa() returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_casa uuid;
  v_email text := (select email from auth.users where id = auth.uid());
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  select casa_id into v_casa from membros where user_id = auth.uid() limit 1;
  if v_casa is not null then return v_casa; end if;

  select casa_id into v_casa from convites where lower(email) = lower(v_email) limit 1;
  if v_casa is not null then
    insert into membros (casa_id, user_id, papel) values (v_casa, auth.uid(), 'membro');
    delete from convites where casa_id = v_casa and lower(email) = lower(v_email);
    return v_casa;
  end if;

  insert into casas (nome) values ('Casa') returning id into v_casa;
  insert into membros (casa_id, user_id, papel) values (v_casa, auth.uid(), 'dono');
  return v_casa;
end $$;
grant execute on function entrar_ou_criar_casa() to authenticated;

-- ---------- Atalhos do iPhone: registra a notificação do C6 ----------
-- O atalho envia o token da casa + o texto da notificação + o modo escolhido.
-- A leitura do texto é feita aqui, então mudar o formato não exige mexer no iPhone.
create or replace function registrar_compra(
  p_token text, p_texto text, p_modo text default 'revisar', p_parcelas int default null, p_pessoa text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_casa uuid; m text[]; v_final text; v_valor numeric; v_quando timestamptz; v_estab text;
  v_cartao uuid; v_cat uuid; v_pessoa uuid; v_id uuid;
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
  if p_pessoa is not null and p_pessoa <> '' then
    select id into v_pessoa from pessoas where casa_id = v_casa and lower(nome) = lower(p_pessoa) limit 1;
  end if;

  insert into compras (casa_id, cartao_id, final, valor, quando, estabelecimento, categoria_id, modo, parcelas, pessoa_id, texto_original)
  values (v_casa, v_cartao, v_final, v_valor, v_quando, v_estab, v_cat,
          coalesce(nullif(p_modo, ''), 'revisar'), p_parcelas, v_pessoa, p_texto)
  on conflict (casa_id, final, valor, quando, estabelecimento) do nothing
  returning id into v_id;

  return json_build_object('ok', true, 'id', v_id, 'valor', v_valor, 'estabelecimento', v_estab,
                           'cartao_encontrado', v_cartao is not null, 'duplicada', v_id is null);
end $$;
grant execute on function registrar_compra(text, text, text, int, text) to anon, authenticated;

-- ---------- Permissões para usuários logados (as regras acima continuam valendo) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- ---------- 005: chave Pix para mensagens de cobrança ----------
alter table casas add column if not exists pix text;

-- ---------- 006: mês fechado ----------
alter table meses add column if not exists fechado boolean not null default false;
