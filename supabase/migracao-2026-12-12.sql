-- ============================================================
-- MIGRAÇÃO 12/12/2026 — Banco de questões, Anotações, Alunos em atenção
-- Rode este arquivo UMA vez no SQL Editor do Supabase (pode repetir sem
-- problema: tudo é "if not exists"). O schema.sql já traz o mesmo bloco.
-- ============================================================

-- Banco de questões: o assunto de cada questão e de qual prova esta foi
-- copiada (para comparar a mesma prova em turmas diferentes).
alter table public.provas add column if not exists assuntos text[] not null default '{}';
alter table public.provas add column if not exists origem_id uuid references public.provas(id) on delete set null;

-- Anotações e ocorrências por aluno. Só o professor que escreveu enxerga.
create table if not exists public.anotacoes (
  id          uuid primary key default gen_random_uuid(),
  cpf         text not null,                 -- dono (professor)
  id_turma    text not null,
  nome_turma  text not null default '',
  id_aluno    text not null default '',      -- id do aluno no Geduc ('' se só o nome)
  nome_aluno  text not null,
  tipo        text not null check (tipo in ('ocorrencia', 'elogio', 'responsavel', 'observacao')),
  texto       text not null,
  data        date not null,
  criado_em   timestamptz not null default now()
);
create index if not exists anotacoes_dono_turma on public.anotacoes (cpf, id_turma, data desc);
alter table public.anotacoes enable row level security;
grant select, insert, update, delete on public.anotacoes to service_role;
