# LOGOS Escola

Uma camada melhor por cima do Geduc (professor.geduc.com.br): a meta é fazer
**tudo que o Geduc faz, só que mais simples e rápido** para o professor. Cada
função do Geduc vira um módulo nosso. O primeiro módulo pronto é a **Frequência**
(o professor vê um aluno por vez com o nome grande, toca em **Presente**,
**Ausente** ou **Falta justificada**, revisa e envia de uma vez).

Sem Chromium: fala HTTP direto com o Geduc (Adianti/PHP), resolvendo o captcha
proof-of-work no servidor.

## Navegação

`Login → Turmas → Turma (hub de módulos) → Módulo`

O hub da turma ([src/lib/modulos.ts](src/lib/modulos.ts)) lista todos os módulos
que o Geduc oferece por turma. Cada um aponta para a classe Geduc que é seu ponto
de entrada; conforme são construídos, deixam de ser "em breve".

| Módulo | Classe Geduc | Status |
|---|---|---|
| Frequência (chamada aluno por aluno) | `PresencaList` | ✅ pronto |
| Registrar Notas | `RegNotasForm` | em breve |
| Conteúdo / Plano de Aula | `ConteudoList` | em breve |
| Avaliações | `AvaliacaoList` | em breve |
| Fechamento Bimestral | `RegNotasbimForm` | em breve |
| Fechamento Anual | `RegNotasFinaisForm` | em breve |
| Conselho de Classe | `NotasConselhoForm` | em breve |
| Relação de Alunos | `AlunosReport` | em breve |
| Pendências de Frequência | `PendenciasPresenca` | em breve |
| Pendências de Conteúdo | `PendenciasConteudo` | em breve |

## Stack

- **Next.js 15** (App Router) — deploy no **Vercel**
- **Supabase** (Postgres) — cadastro automático de professores por CPF

## Como a chamada funciona (fluxo Geduc mapeado)

1. `login` → resolve o captcha PoW, devolve o cookie de sessão do Geduc
2. `TelaAbertura` → turmas do professor (menu aninhado: escola → turma → ações)
3. `PresencaFormReg&onEdit` → disciplinas e bimestres da turma
4. `PresencaFormReg&CarregaAluno` → lista de alunos do dia (o bimestre é
   **detectado automaticamente** pela data, pois o Geduc não expõe o intervalo
   de cada bimestre)
5. `PresencaFormReg&onSavenew` → salva a chamada (arrays `IDALUNO[]`,
   `DIAREG[]`, `IDPRESENCA[]`, `REGISTRO[]`; marcação `P`/`F`/`FJ`)

Regras do Geduc respeitadas: período na mesma semana, bimestre compatível com a
data, e só dias com aula geram chamada.

## Segurança

- **Nenhuma senha é guardada.** A senha serve só para o login no Geduc e é
  descartada.
- A sessão do Geduc vive **cifrada (AES-256-GCM)** num cookie httpOnly no
  navegador do professor — combina com o Vercel serverless.
- O Supabase guarda **apenas o CPF** de quem entrou (cadastro automático).

## Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha:

```
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...        # só no servidor, nunca no navegador
SESSION_SECRET=...                   # 32 bytes em base64 (comando abaixo)
GEDUC_BASE_URL=https://professor.geduc.com.br/
```

Gerar o `SESSION_SECRET`:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## Rodar local

```
npm install
npm run dev        # http://localhost:3000  (usa Turbopack)
```

> O build usa `--turbopack` de propósito: o caminho do projeto contém `!`, que o
> webpack recusa. No Vercel isso não ocorre.

## Supabase

Rode o SQL de `supabase/schema.sql` no SQL Editor do projeto (cria a tabela
`professores`, com RLS ligado e sem política pública — acesso só pelo servidor).

## Deploy no Vercel

1. Importe o repositório no Vercel.
2. Defina as 4 variáveis de ambiente acima no projeto Vercel.
3. Deploy. O `next build` do Vercel cuida do resto.
