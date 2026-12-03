-- Mês fechado: o app bloqueia edições até ser reaberto
alter table meses add column if not exists fechado boolean not null default false;
