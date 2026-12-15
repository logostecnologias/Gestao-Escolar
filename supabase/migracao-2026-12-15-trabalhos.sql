-- Trabalhos (seminário, trabalho etc.): ficam na tabela de provas com tipo 'trabalho'.
-- A nota de cada aluno é digitada pelo professor e fica em notas_ajustadas.
alter table public.provas add column if not exists tipo text not null default 'prova';
