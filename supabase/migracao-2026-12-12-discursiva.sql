-- ============================================================
-- MIGRAÇÃO 12/12/2026 — Nota das questões DISCURSIVAS
-- Rode este arquivo UMA vez no SQL Editor do Supabase (pode repetir sem
-- problema: tudo é "if not exists"). O schema.sql já traz o mesmo bloco.
--
-- A prova pode ter parte discursiva: `valor_discursiva` é quanto valem,
-- somadas, todas as discursivas (0 = prova só de objetivas). Cada aluno tem
-- UMA nota de discursiva (a soma de todas), pintada no gabarito ou lançada
-- no app; null = ainda não lançada.
-- ============================================================
alter table public.provas add column if not exists valor_discursiva numeric(6,2) not null default 0;
alter table public.prova_respostas add column if not exists discursiva numeric(6,2);
