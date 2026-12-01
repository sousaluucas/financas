-- Chave Pix usada nas mensagens de cobrança (fica no banco, nunca no código)
alter table casas add column if not exists pix text;
