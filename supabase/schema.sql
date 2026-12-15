-- Tabela única do MVP: cadastro automático de professores por CPF.
-- Nenhuma senha é guardada. O login real acontece no Geduc; aqui só
-- registramos quem entrou e quando.

create table if not exists public.professores (
  cpf           text primary key,
  criado_em     timestamptz not null default now(),
  ultimo_acesso timestamptz not null default now()
);

-- O acesso é só pelo servidor (chave service_role), então mantemos o RLS
-- ligado e sem políticas públicas: ninguém lê/escreve direto do navegador.
alter table public.professores enable row level security;

-- Projetos Supabase novos não dão permissão automática nas tabelas criadas por
-- SQL: sem isto, o servidor recebe "permission denied for table professores".
grant select, insert, update on public.professores to service_role;

-- ============================================================
-- PROVAS (módulo "Provas e Gabaritos")
-- O professor monta a prova, imprime os cartões-resposta e corrige
-- pela câmera. Cada prova guarda uma "foto" da lista de alunos no
-- momento da criação: o nº impresso no cartão aponta para ela.
-- ============================================================
create table if not exists public.provas (
  id               uuid primary key default gen_random_uuid(),
  cpf              text not null,                 -- dono (professor)
  id_turma         text not null,
  nome_turma       text not null default '',
  id_disciplina    text not null default '',
  nome_disciplina  text not null default '',
  titulo           text not null,
  data_prova       date,
  num_questoes     int  not null check (num_questoes between 1 and 75),
  num_alternativas int  not null check (num_alternativas between 2 and 5),
  -- uma posição por questão: 'A'..'E', '' (sem resposta definida) ou '*' (anulada)
  gabarito         text[] not null,
  valor            numeric(6,2) not null default 10,
  -- [{ "numero": 1, "idAluno": "123", "nome": "FULANO" }, ...]
  alunos           jsonb not null default '[]'::jsonb,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
create index if not exists provas_dono_turma on public.provas (cpf, id_turma, criado_em desc);
alter table public.provas enable row level security;

-- Respostas lidas de cada cartão (uma linha por aluno da prova).
create table if not exists public.prova_respostas (
  prova_id   uuid not null references public.provas(id) on delete cascade,
  numero     int  not null,                       -- nº do aluno no cartão
  nome_aluno text not null default '',
  -- uma posição por questão: 'A'..'E', '' (em branco) ou '#' (mais de uma)
  respostas  text[] not null,
  lido_em    timestamptz not null default now(),
  primary key (prova_id, numero)
);
alter table public.prova_respostas enable row level security;

-- ============================================================
-- PERMISSÕES da chave de servidor (service_role / sb_secret_...).
-- Sem isto o Supabase responde 403 "permission denied" (42501).
-- ============================================================
grant usage on schema public to service_role;
grant select, insert, update, delete on public.professores, public.provas, public.prova_respostas to service_role;

-- ============================================================
-- HISTÓRICO DE CHAMADAS
-- Gravado ANTES de enviar ao Geduc: se o Geduc recusar ou cair, o
-- professor refaz a partir daqui sem marcar tudo de novo. Uma linha
-- por turma + disciplina + dia (reenviar atualiza a mesma linha).
-- ============================================================
create table if not exists public.chamadas (
  id               uuid primary key default gen_random_uuid(),
  cpf              text not null,                 -- dono (professor)
  id_turma         text not null,
  nome_turma       text not null default '',
  id_disciplina    text not null,
  nome_disciplina  text not null default '',
  data_aula        date not null,
  id_bimestre      text not null default '',
  -- [{ "idAluno": "123", "diaReg": "2026-11-30", "ordem": 1, "nome": "FULANO", "registro": "P" }, ...]
  alunos           jsonb not null default '[]'::jsonb,
  status           text not null default 'pendente' check (status in ('pendente', 'enviada', 'erro')),
  erro             text,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  enviada_em       timestamptz,
  unique (cpf, id_turma, id_disciplina, data_aula)
);
create index if not exists chamadas_dono_turma on public.chamadas (cpf, id_turma, data_aula desc);
alter table public.chamadas enable row level security;
grant select, insert, update, delete on public.chamadas to service_role;


-- ============================================================
-- BANCO DE QUESTÕES + ANOTAÇÕES (12/12/2026; também em migracao-2026-12-12.sql)
-- ============================================================

-- Banco de questões: o assunto de cada questão e de qual prova esta foi
-- copiada (para comparar a mesma prova em turmas diferentes).
alter table public.provas add column if not exists assuntos text[] not null default '{}';
alter table public.provas add column if not exists origem_id uuid references public.provas(id) on delete set null;

-- Discursivas (migração 12/12/2026): quanto valem somadas (0 = só objetivas)
-- e a nota de cada aluno (a soma de todas; null = ainda não lançada).
alter table public.provas add column if not exists valor_discursiva numeric(6,2) not null default 0;
alter table public.prova_respostas add column if not exists discursiva numeric(6,2);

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

-- Nota ajustada pelo professor ao enviar ao Geduc (migração 13/12/2026):
-- {"<nº do aluno na prova>": nota final}. Substitui a nota do cartão no
-- Geduc e no boletim; {} = nenhum ajuste.
alter table public.provas add column if not exists notas_ajustadas jsonb not null default '{}'::jsonb;
-- Trabalhos (seminário etc.): mesma tabela, tipo 'trabalho'; a nota digitada fica em notas_ajustadas.
alter table public.provas add column if not exists tipo text not null default 'prova';

-- ============================================================
-- PLANOS DE AULA (migração 14/12/2026; também em migracao-2026-12-14-planos.sql)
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

-- Planos de Aula: calendário (Geduc) e documentos (migracao-2026-12-15-planos-calendario.sql)
alter table public.planos add column if not exists calendario jsonb not null default '{}'::jsonb;
alter table public.planos add column if not exists documento  jsonb not null default '{}'::jsonb;
