-- ============================================================
-- MIGRAÇÃO 14/12/2026 — PLANOS DE AULA
-- Rode este arquivo UMA vez no SQL Editor do Supabase (pode repetir sem
-- problema: tudo é "if not exists"). O schema.sql já traz o mesmo bloco.
--
-- `planos`: o plano do ano de uma turma + componente (um por professor),
-- uma fila de itens em ordem (jsonb), cada um com quantas aulas leva.
-- `plano_aulas`: o que aconteceu em cada aula (dada / outro conteúdo / sem
-- aula) e quando foi lançada no Geduc. Uma linha por dia (aula dupla = 1).
-- ============================================================
create table if not exists public.planos (
  id               uuid primary key default gen_random_uuid(),
  cpf              text not null,                 -- dono (professor)
  id_turma         text not null,
  nome_turma       text not null default '',
  id_disciplina    text not null,
  nome_disciplina  text not null default '',
  ano_escolar      int,
  livro            text,                          -- id do livro de origem (ou null)
  itens            jsonb not null default '[]'::jsonb,
  inicio           date not null default current_date,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  unique (cpf, id_turma, id_disciplina)
);
alter table public.planos enable row level security;

create table if not exists public.plano_aulas (
  plano_id      uuid not null references public.planos(id) on delete cascade,
  data          date not null,
  situacao      text not null check (situacao in ('dada', 'outro', 'sem_aula')),
  item_id       text,
  habilidade    text not null default '',
  utematica     text not null default '',
  objcon        text not null default '',
  enviado_em    timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (plano_id, data)
);
alter table public.plano_aulas enable row level security;

grant select, insert, update, delete on public.planos, public.plano_aulas to service_role;
