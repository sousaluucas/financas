-- =====================================================================
-- 010 — Módulo Fatura (análise da fatura do cartão, separada do resto do app).
-- Não mexe em compras, categorias nem no Orçamento. Rode este arquivo uma vez no SQL Editor.
-- =====================================================================

-- Uma fatura por vencimento e casa
create table if not exists faturas_importadas (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  vencimento date not null,
  nome_arquivo text,
  criado_em timestamptz not null default now(),
  unique (casa_id, vencimento)
);

-- Lançamentos como vieram do CSV do banco
create table if not exists fatura_lancamentos (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  fatura_id uuid not null references faturas_importadas(id) on delete cascade,
  data date not null,
  final text not null,
  titular text not null default '',
  descricao text not null,
  parcela text not null default 'Única',
  valor numeric(12,2) not null
);
create index if not exists fatura_lanc_por_fatura on fatura_lancamentos (fatura_id);

-- Trecho do nome do estabelecimento → grupo (editável no app)
create table if not exists fatura_regras (
  id uuid primary key default gen_random_uuid(),
  casa_id uuid not null references casas(id) on delete cascade,
  padrao text not null,
  grupo text not null,
  unique (casa_id, padrao)
);

-- Configuração do módulo (uma linha por casa)
create table if not exists fatura_config (
  casa_id uuid primary key references casas(id) on delete cascade,
  limite_combustivel numeric(12,2) not null default 400,
  senha_zip text,                            -- senha dos zips do banco (só a casa logada lê)
  regras_semeadas boolean not null default false
);

-- Segurança: cada casa só enxerga o que é dela (mesma regra das outras tabelas)
do $$
declare t text;
begin
  foreach t in array array['faturas_importadas', 'fatura_lancamentos', 'fatura_regras', 'fatura_config'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists casa_rw on %I', t);
    execute format('create policy casa_rw on %I for all using (casa_id in (select minhas_casas())) with check (casa_id in (select minhas_casas()))', t);
  end loop;
end $$;

grant select, insert, update, delete on faturas_importadas, fatura_lancamentos, fatura_regras, fatura_config to authenticated;
