-- Libera as tabelas para usuários logados (a proteção por casa continua nas regras de segurança).
-- Projetos novos do Supabase não fazem isso automaticamente.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
