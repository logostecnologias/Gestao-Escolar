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
