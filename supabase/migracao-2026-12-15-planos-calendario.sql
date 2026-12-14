-- Planos de Aula: calendário de aulas lido do Geduc + dados dos documentos (SEMED).
-- Idempotente: pode rodar de novo sem problema.
alter table public.planos add column if not exists calendario jsonb not null default '{}'::jsonb;
alter table public.planos add column if not exists documento  jsonb not null default '{}'::jsonb;
