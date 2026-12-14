# SIEG

**Sistema Integrado de Educação e Gestão**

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
| Provas e Gabaritos (gabarito no PDF da prova ou cartão + correção pela câmera) | — (nosso) | ✅ pronto |
| Alunos e Anotações (ficha, anotações e o filtro "Em atenção" — antes um módulo à parte; `/alunos/atencao` redireciona) | — (nosso) | ✅ pronto |
| Registrar Notas | `RegNotasForm` | em breve |
| Planos de Aula (plano do ano por disciplina; calendário; confirmar a aula e lançar no Geduc; anual/mensal em Word/PDF) | `RegistrarConteudoFormNew` | ✅ pronto |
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

## Como as provas funcionam

1. **Nova prova** (`/prova`): nome, componente curricular, dia, nº de questões
   (até 75), alternativas (A–B até A–E) e valor. A lista de alunos vem da
   chamada daquele dia no Geduc e fica **congelada na prova** — o nº de cada
   aluno é o que vai impresso no cartão. Com 2+ componentes na turma há a
   opção **"Todos os componentes"** (`TODOS_COMPONENTES` em
   [tipos.ts](src/lib/prova/tipos.ts)): a mesma nota vale para todos — o envio
   ao Geduc grava em cada um, e no boletim e nas médias da ficha a prova entra
   em cada componente. A lista de alunos vem do 1º componente (é a mesma turma).
2. **Gabarito**: toque na letra certa de cada questão. Questão pode ser
   anulada (todos ganham o ponto). **Não há câmera nesta aba** (foi removida:
   professor passava as provas dos alunos ali achando que corrigia, e nada era
   salvo). A única câmera é a da aba Corrigir. A prova sempre abre na aba
   Gabarito (ou na aba pedida na URL) — o professor não quer cair direto em
   Corrigir.
3. **Imprimir** — dois jeitos, a câmera corrige os dois. No topo da aba,
   **"Quem vai fazer a prova"**: caixas de marcar por aluno (todos marcados
   de início, "Marcar/Desmarcar todos"). Só os marcados recebem cópia com nome
   no PDF e cartão "Um por aluno" — quem não faz a prova fica de fora. A
   escolha fica guardada no aparelho, por prova
   ([EscolherAlunos.tsx](src/components/prova/EscolherAlunos.tsx)).
   - **Na própria prova (o normal):** o professor envia o PDF da prova dele e
     baixa um PDF com uma cópia por aluno. Cada cópia ganha o nome/nº no topo
     da 1ª página e o **bloco de gabarito na última página** — o número de
     páginas nunca muda. A última página é desenhada com `pdf.js` e vira um
     mapa de tinta em células de 1 mm ([espaco.ts](src/lib/prova/espaco.ts)):
     o bloco vai sozinho para o **espaço livre mais baixo** (desvia de rodapé,
     nº de página etc.). Sem espaço livre, a página é encolhida (conteúdo
     colado no topo). Na prévia o professor **arrasta o bloco** e **muda o
     tamanho** (controle deslizante ou puxando o canto), de 90% a 150% — o
     mínimo é travado: medido com fotos simuladas, 85% ainda lê e 80% já falha
     a meia distância. A borda fica vermelha se o bloco cobrir alguma coisa. Tudo roda no navegador com `pdf-lib`
     ([pdf.ts](src/lib/prova/pdf.ts), [ProvaPdf.tsx](src/components/prova/ProvaPdf.tsx));
     o PDF não vai para o servidor e as páginas originais entram uma vez só no
     arquivo final (40 alunos não viram 40× o tamanho).
   - **Cartão separado:** um cartão A4 por aluno e/ou em branco. SVG em
     milímetros ([FolhaResposta.tsx](src/components/prova/FolhaResposta.tsx)).
4. **Corrigir**: a câmera fica aberta e o professor só vai passando as
   provas. Com **"Salvar sozinho"** (padrão, guardado por aparelho), cada
   gabarito é salvo sem toque nenhum — selo "✓ Ana — 8,5" na câmera e
   "Desfazer" por 10 s. A regra está em [automatico.ts](src/lib/prova/automatico.ts):
   só salva sozinho se a câmera leu **duas vezes seguidas com resultado
   idêntico**, o código do aluno passou na paridade, é desta prova e da
   lista, toda questão tem uma letra só com marca firme (confiança ≥ 0,35) e
   o aluno ainda não tinha sido corrigido. Mesma folha de novo, igual: não
   faz nada. Qualquer dúvida abre o painel para o professor conferir (de
   outra prova, nenhum aluno vem sugerido). Depois de cada leitura a câmera
   trava até a folha sair do quadro ou ser trocada (mexer > 8%), para nunca
   contar a mesma folha duas vezes. Desligado, todo gabarito abre o painel.
   **Marca fraca nunca vira "em branco" calada** ([omr.ts](src/lib/prova/omr.ts)):
   cada bolinha é comparada com as bolinhas vazias da mesma coluna na mesma
   folha, e o papel de referência é medido em volta de cada bolinha (sombra
   não inventa marca). Lápis claro, X, risco, ponto e pintura falhada são
   detectados como "marca fraca": a câmera para e o painel mostra **o recorte
   da foto de cada questão em dúvida** (em branco, 2+ marcas ou fraca), com
   as letras para o professor escolher ali mesmo
   ([ConferirNaFoto.tsx](src/components/prova/ConferirNaFoto.tsx)). **Marca
   fraca vem pendente, sem letra escolhida**, e "Salvar" fica travado até o
   professor decidir cada uma olhando a foto (a câmera só dá a dica). Motivo:
   com sombra dura, uma bolinha vazia pode parecer tão escura quanto um risco
   leve (medido: vazia na sombra até 0,27; risco real a partir de 0,12) —
   nessa faixa, só quem olha a foto decide. Medido em fotos simuladas (boa,
   média, ruim, tremida, escura, impressão fraca, 480×640, sombra dura, sujeira
   e dobra no papel): nenhuma marca lida como branco, nenhuma bolinha vazia
   lida como marcada sem conferência, nenhum erro salvo sozinho.
   **Foto do gabarito:** a cada correção pela câmera, o gabarito (cartão ou
   bloco, com o nome impresso) é recortado do mesmo quadro que deu a leitura,
   endireitado, em tons de cinza, e vira um JPEG de ~25–80 KB
   ([recorte.ts](src/lib/prova/recorte.ts), [fotoCliente.ts](src/lib/prova/fotoCliente.ts)).
   Serve para o professor mostrar ao aluno se ele questionar a nota: aparece
   na aba Notas ao abrir o aluno (toque amplia). A foto sobe depois da nota —
   se falhar, a nota fica salva e aparece um aviso. Nova leitura troca a foto;
   descartar a correção ou apagar a prova apaga a foto. Edição manual em
   Notas mantém a foto. Provas corrigidas antes disso aparecem "Sem foto".
5. **Notas**: média, maior/menor, acerto por questão e "Copiar notas" (cola
   direto numa planilha).

   **Questões discursivas (opcional).** Na nova prova (ou depois, no
   Gabarito) o professor diz quanto as discursivas valem **somadas** — campo
   vazio = prova só de marcar. As objetivas passam a valer o resto
   (`valor − valorDiscursiva`) e a nota final é objetivas + discursivas
   (`corrigir` em [tipos.ts](src/lib/prova/tipos.ts)). Cada aluno tem **uma**
   nota de discursiva: a soma dos pontos de todas as discursivas dele.
   - **No papel** (só se as discursivas valem de 0,5 a 10): o cartão e o
     bloco ganham a linha "NOTA DAS DISCURSIVAS — a soma de todas as questões
     discursivas (só o professor pinta)" com bolinhas `,5 · 0 · 1 · … · máximo`.
     O professor corrige as discursivas à mão e pinta a soma (um inteiro e, se
     tiver meio ponto, o ,5). Cada bolinha tem lugar fixo (o inteiro k está
     sempre no mesmo x), e o leitor olha sempre as 11 posições: se o valor mudar
     depois de imprimir, nada se desloca e nota acima do valor vai para
     conferência. No bloco, a linha fica **abaixo do quadro dos marcadores**
     (o quadro é igual com ou sem ela). O papel com a linha avisa o leitor pela
     posição do quadradinho de orientação (cartão: 7 mm à direita; bloco: 4 mm
     abaixo) — é assim que o leitor sabe se a linha existe e nunca lê texto da
     prova como nota. Folhas impressas antes de definir as discursivas
     continuam sendo lidas (nota fica pendente).
   - **Na câmera:** mesmos limites das questões. Nota firme e dentro do valor
     salva sozinha com as objetivas. Linha em branco: as objetivas salvam e a
     discursiva fica **pendente** (selo "falta a discursiva"). Marca fraca, 2+
     bolinhas ou acima do valor: o painel mostra a foto da linha, nada
     pré-escolhido, e "Salvar" trava até o professor escolher (ou tocar em
     "Lançar depois"). Reler uma folha com a linha em branco não apaga a nota
     já lançada.
   - **No app:** em Notas, ao abrir o aluno, "Soma das discursivas" + Lançar
     (`PATCH /api/provas/:id/respostas`). Aviso no topo enquanto houver aluno
     sem a nota; a nota dele aparece com "+ disc.?" e conta só as objetivas.
     **Aluno sem a discursiva não vai ao Geduc** (nunca vai nota parcial). No
     boletim, nota parcial aparece com `*`; a planilha ganha as colunas
     Objetivas e Discursivas.
   - Diminuir o valor das discursivas abaixo de uma nota já lançada é
     recusado; zerar transforma a prova em só objetiva (as notas ficam
     guardadas, sem contar).
   - Medido com fotos simuladas (cartão e bloco, 2,5 a 10 pontos, boa, média,
     ruim, 480×640, sombra dura; impressas com e sem a linha; valor mudado
     depois de imprimir): nenhuma nota errada salva sozinha, nenhuma objetiva
     afetada.
6. **Enviar ao Geduc** (na aba Notas): o professor escolhe o **componente
   curricular** (vem o da prova; trocar ali grava o novo na prova — só os
   componentes que ele tem na turma no Geduc, ou **Todos**, que grava a mesma
   coluna em cada componente, um de cada vez, e soma a conferência), o bimestre e em
   qual sub-avaliação a prova entra (Nota 1…4 — já criadas pela escola no
   Geduc), confere aluno por aluno e envia. Vai para a tela "Registrar Notas"
   ([notas.ts](src/lib/geduc/notas.ts)): o `onSave` do Geduc recebe a grade
   INTEIRA, então o servidor recarrega a grade na hora, reenvia tudo como está
   e troca só a coluna escolhida; depois relê para conferir. Aluno sem cartão,
   transferido ou fora do Geduc não vai. O "Fechamento Bimestral" (que leva a
   média ao boletim) continua sendo feito no Geduc.

   **Nota ajustada:** tocando na nota de um aluno, o professor digita a **nota
   final** dele (ponto extra por fora, segunda chamada de quem não tem
   cartão, ou a nota inteira de quem está sem a discursiva). Ela vai ao
   Geduc no lugar da do cartão, de 0 até a nota máxima do Geduc; digitar a
   mesma da prova ou apagar desfaz o ajuste. Fica guardada na prova
   (`provas.notas_ajustadas`, `{"nº do aluno": nota}`) **quando o professor
   envia** — assim um reenvio não apaga o ponto extra. Vale também no
   boletim (célula amarela; na média entra no máximo 10), aparece na aba
   Notas ("ajustada · prova 6,5") e numa coluna "Nota ajustada" do Copiar
   notas e da planilha. As estatísticas da aba Análise continuam usando a
   nota do cartão (são sobre a prova). Transferido ou fora do Geduc não
   pode ser ajustado.

   **Como a nota do bimestre é composta no Geduc** (regras da escola):
   4 notas por bimestre e disciplina (Nota 1…4, cada uma de 0 a 10); a média
   do bimestre é a soma dividida **só pelas notas lançadas** (vazia não
   conta); média para aprovação **7**. O que cada Nota representa é escolha
   do professor. Juntar várias atividades numa mesma Nota e a recuperação o
   professor faz **no próprio Geduc** — o SIEG não automatiza esses casos.
7. **Análise** (aba própria, ao lado de Notas): destaque das questões em que a turma mais errou, distribuição das notas em 5 faixas, quantos
   ficaram abaixo da média da escola (**7**, constante `MEDIA_ESCOLA` em
   [relatorio.ts](src/lib/prova/relatorio.ts)), e a **análise por questão** —
   quantos marcaram cada letra, a alternativa errada que mais confundiu,
   quem marcou o quê, e avisos: "mais gente marcou outra letra do que a
   certa" (gabarito suspeito) e "quem foi melhor na prova errou mais esta"
   (discriminação negativa: 27% melhores × 27% piores, só com 6+ cartões).
   "Baixar planilha" gera CSV (`;`, vírgula decimal, BOM) com a resposta de
   cada questão — abre direto no Excel.
8. **Boletim da turma** (`/prova/boletim`, botão na lista de provas): todas
   as provas lado a lado, por aluno, filtrando disciplina e bimestre (o
   bimestre vem da data da prova — mesma regra do envio ao Geduc). O aluno é
   o mesmo entre provas pelo id do Geduc; prova sem lista casa pelo nome. A
   média do aluno é em 10 e conta só as provas que ele fez (mesma regra do
   Geduc: divide só pelo que foi lançado). Prova que vale menos de 10 entra
   convertida para 10, então a média só bate com a do Geduc quando as provas
   valem 10. As notas são
   sempre recalculadas do gabarito atual. A busca no Supabase é paginada (o
   Supabase corta em 1000 linhas).

Os cálculos dos relatórios são puros ([relatorio.ts](src/lib/prova/relatorio.ts))
— servem ao navegador e ao servidor e dá para testá-los sem tela nem banco.

O leitor óptico ([omr.ts](src/lib/prova/omr.ts)) roda **no navegador**, sem
OpenCV: limiar adaptativo → manchas quadradas (os 4 marcadores dos cantos +
um quadradinho de orientação) → homografia → escuridão do miolo de cada
bolinha. Funciona com a folha torta, de cabeça para baixo ou deitada. Uma faixa
de 12 bits identifica o aluno (7 bits), a prova (4 bits) e tem paridade. A
geometria é única em [layout.ts](src/lib/prova/layout.ts) — mudar o cartão é
mudar só ali.

Cada formato é um **molde** (`moldeCartao`, `moldeBloco`): 4 marcadores, a
orientação, as bolinhas e o código, em mm relativos aos próprios marcadores. O
leitor testa todos e fica com o que encaixa — por isso o bloco pode sair em
qualquer tamanho de papel (A4, Carta, Ofício, A5) e ser fotografado com a
página inteira ou só o rodapé no quadro. Para não confundir bolinha pintada com
marcador, o leitor confere que as quinas do marcador, já endireitado, são pretas.

Tabelas: `provas` e `prova_respostas` em [supabase/schema.sql](supabase/schema.sql)
(rode o arquivo no SQL Editor do Supabase; ele é idempotente). As discursivas
usam `provas.valor_discursiva` e `prova_respostas.discursiva`
([migracao-2026-12-12-discursiva.sql](supabase/migracao-2026-12-12-discursiva.sql));
antes dessa migração o resto funciona e definir discursivas avisa para rodá-la.
A nota ajustada usa `provas.notas_ajustadas`
([migracao-2026-12-13-ajuste.sql](supabase/migracao-2026-12-13-ajuste.sql));
sem ela o envio ao Geduc funciona normalmente e só enviar com nota ajustada
avisa para rodá-la.

## Como os planos de aula funcionam

Decisões do Markus (14–15/12/2026): o professor monta **um plano do ano por turma +
disciplina** (reaproveitável em outra turma). Ao Geduc só vai o plano **diário**:
data, **um** código BNCC (lista fechada do Geduc), unidade temática e objeto do
conhecimento. Plano **anual** e **mensal** vão para a SEMED: o professor **baixa**
em Word ou PDF.

- **Por disciplina, não por componente.** No 9º ano o Geduc divide Português em
  "Leit. e Análise Linguística" e "Leitura e Produção Textual"; o plano é um só
  ("Língua Portuguesa", o livro inteiro). Cada dia de aula, de qualquer um dos
  horários, pega o próximo conteúdo, e o envio vai para o(s) componente(s) que
  têm horário naquele dia. O plano guarda os ids em `id_disciplina`
  ("308971,308972") ([livros.ts](src/lib/planos/livros.ts) `agruparDisciplinas`).
- **O plano é uma fila** de conteúdos ([tipos.ts](src/lib/planos/tipos.ts)), cada
  um com bimestre, BNCC, os dois textos e quantas aulas leva. **Um dia de aula =
  uma aula da fila** (aula dupla e os dois componentes no mesmo dia contam uma
  vez; o mesmo conteúdo vai para todos os horários do dia).
- **Calendário vindo do Geduc** ([servidor.ts](src/lib/planos/servidor.ts)): o
  SIEG lê o ano inteiro da tela de conteúdo (só leitura, ~45 s, em pedaços de 6
  semanas) e guarda em `planos.calendario`. Conferido em 14/12/2026: o Geduc
  **tira os feriados e folgas da SEMED** da semana, então o calendário já sai
  certo. As datas dos bimestres só aparecem no aviso "período fora do intervalo
  do Nº bimestre que compreende de … até …": o SIEG lê esse aviso. A semana que
  cruza a virada de bimestre é **recortada** ao bimestre (o Geduc recusa o
  período inteiro). Lê de novo sozinho a cada 7 dias ou no "Atualizar calendário".
- **Semanas futuras**: o Geduc pode ainda não mostrar (a semana de 14/12 veio
  vazia também na chamada). Daqui para a frente, semana vazia recebe o **horário
  semanal** do professor (dias da semana aprendidos das últimas semanas) como
  previsão, marcada "pelo seu horário"; confirmar só quando o Geduc abrir o dia.
- **Agenda** (`agenda`): os dias sem registro, em ordem, pegam a fila a partir
  do que já foi dado — inclusive os que passaram sem confirmar ("falta
  confirmar", em amarelo). "Não teve aula" não gasta conteúdo; "Outro
  conteúdo" vai ao Geduc sem andar o plano.
- **O livro não cabe no ano real**: o Português Linguagens 9º prevê 148 aulas
  (5 por semana) e a turma 91 teve 99 dias de aula em 2026. **"Ajustar ao
  calendário"** reparte as aulas de cada bimestre pelos dias que ele tem (≥ 1
  por conteúdo; mantém o já dado); se um bimestre tem mais conteúdos que dias, a
  tela avisa para juntar ou remover.
- **Telas**: Calendário (Mês — clique no dia abre; Semana; Dia), Plano do ano
  (conteúdos por bimestre com as datas dadas/previstas) e Documentos.
- **Documentos** ([documento.ts](src/lib/planos/documento.ts), Word em
  [docx.ts](src/lib/planos/docx.ts) sem biblioteca, PDF em
  [pdfDoc.ts](src/lib/planos/pdfDoc.ts) com pdf-lib, gerados no navegador):
  anual no modelo da SEMED (UEB Galileu Clementino: cabeçalho, identificação com
  CPF, unidades temáticas, conteúdos por bimestre/unidade, objetivos do Manual,
  métodos, avaliação, referências, atividades permanentes, recursos, obs.);
  mensal = cabeçalho + as aulas do mês (data, BNCC, unidade temática, objeto).
  Escola e professor ficam salvos e passam para os próximos planos.
- **Do livro**: o roteiro do *Português Linguagens 9º ano* (Saraiva) está em
  [livros/linguagens-9.json](src/lib/planos/livros/linguagens-9.json), extraído do
  Manual do Professor (sumário + blocos "Habilidades:" da margem). O PDF do livro
  **não** vai para o repositório (direito autoral).
- **No Geduc** ([conteudo.ts](src/lib/geduc/conteudo.ts)): o `onSave` recebe a
  semana inteira, então o envio relê a semana na hora e reenvia todas as linhas
  como estão, trocando só as do dia; o código BNCC vira o id interno pela lista
  do próprio Geduc; depois confere relendo. O registro é gravado **antes**: se o
  Geduc falhar, a aula fica "não foi ao Geduc" com **Enviar de novo**.
- **Fim da chamada**: cartão "Plano de hoje" só com **Confirmar e enviar**.

Tabelas `planos` e `plano_aulas`
([migracao-2026-12-14-planos.sql](supabase/migracao-2026-12-14-planos.sql)) e as
colunas `planos.calendario` / `planos.documento`
([migracao-2026-12-15-planos-calendario.sql](supabase/migracao-2026-12-15-planos-calendario.sql)).

## Segurança

- **Nenhuma senha é guardada.** A senha serve só para o login no Geduc e é
  descartada.
- A sessão do Geduc vive **cifrada (AES-256-GCM)** num cookie httpOnly no
  navegador do professor — combina com o Vercel serverless.
- O Supabase guarda **apenas o CPF** de quem entrou (cadastro automático).
- **Fotos dos gabaritos** (dado de menores): bucket **privado** `gabaritos`
  no Supabase Storage, caminho `<idProva>/<nº>.jpg`. Só o servidor grava e
  lê, sempre depois de conferir que a prova é do professor logado; para ver,
  o servidor gera um link assinado que vale 10 min
  ([fotos.ts](src/lib/prova/fotos.ts)). Só aceita JPEG de até 1 MB e só
  para aluno que já tem correção salva.

## Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha:

```
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SECRET_KEY=sb_secret_...    # só no servidor, nunca no navegador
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
O bucket privado `gabaritos` (fotos) é criado sozinho na primeira foto.

## Deploy no Vercel

1. Importe o repositório no Vercel.
2. Defina as 4 variáveis de ambiente acima no projeto Vercel.
3. Deploy. O `next build` do Vercel cuida do resto.
