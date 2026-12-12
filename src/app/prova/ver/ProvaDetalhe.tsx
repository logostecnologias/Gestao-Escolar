"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { codigoDaProva } from "@/lib/prova/layout";
import type { ResultadoLeitura } from "@/lib/prova/omr";
import type { FotoGabarito } from "@/lib/prova/recorte";
import { ConferirNaFoto } from "@/components/prova/ConferirNaFoto";
import { corrigir, formatarNota, MULTIPLA, type Prova, type RespostaAluno } from "@/lib/prova/tipos";
import { SemSessao, isoParaBR, pedir } from "@/lib/prova/http";
import { Topo } from "@/components/Topo";
import { Icone } from "@/components/Icone";
import { FolhaResposta } from "@/components/prova/FolhaResposta";
import { GradeQuestoes } from "@/components/prova/GradeQuestoes";
import { Scanner, type AvisoScanner } from "@/components/prova/Scanner";
import { decidir } from "@/lib/prova/automatico";
import { ProvaPdf } from "@/components/prova/ProvaPdf";
import { EscolherAlunos, useEscolhaDeAlunos } from "@/components/prova/EscolherAlunos";
import { EnviarGeduc } from "@/components/prova/EnviarGeduc";
import { EditorAssuntos } from "@/components/prova/EditorAssuntos";
import { UsarEmOutraTurma } from "@/components/prova/UsarEmOutraTurma";
import { AnaliseQuestoes, DistribuicaoNotas } from "@/components/prova/AnaliseQuestoes";
import { MEDIA_ESCOLA, abaixoDaMedia, gerarCsv, mediaDaProva, nomeArquivo, planilhaDaProva, resumirNotas } from "@/lib/prova/relatorio";
import { baixarTexto } from "@/lib/prova/baixar";
import { enviarFoto } from "@/lib/prova/fotoCliente";

type Aba = "gabarito" | "cartoes" | "corrigir" | "notas" | "analise";
const ABAS: { chave: Aba; rotulo: string }[] = [
  { chave: "gabarito", rotulo: "Gabarito" },
  { chave: "cartoes", rotulo: "Imprimir" },
  { chave: "corrigir", rotulo: "Corrigir" },
  { chave: "notas", rotulo: "Notas" },
  { chave: "analise", rotulo: "Análise" },
];

/** Cartão lido esperando o professor conferir e salvar. */
interface Leitura {
  numero: number; // 0 = ainda não identificado
  nome: string; // usado quando a prova não tem lista
  respostas: string[];
  avisos: string[];
  /** foto do gabarito (recortada do mesmo quadro da leitura) */
  recorte: FotoGabarito | null;
  /** questões com marca fraca (o que a câmera viu ali, para o professor decidir) */
  fracas?: boolean[];
  /**
   * Questões com marca fraca ainda sem decisão do professor. Marca fraca não
   * entra nem como letra nem como "em branco" sem alguém olhar a foto: com
   * sombra, uma bolinha vazia pode parecer tão escura quanto um risco leve.
   */
  pendentes?: number[];
  /** letra que a câmera achou em cada questão (dica nas marcas fracas) */
  sugestoes?: string[];
}

/** Respostas da câmera prontas para o painel: marca fraca fica pendente, sem letra. */
function paraConferir(r: ResultadoLeitura): Pick<Leitura, "respostas" | "fracas" | "pendentes" | "sugestoes"> {
  const pendentes = r.respostas.map((_, i) => (r.fracas?.[i] ? i : -1)).filter((i) => i >= 0);
  return {
    respostas: r.respostas.map((v, i) => (r.fracas?.[i] ? "" : v)),
    fracas: r.fracas,
    pendentes,
    sugestoes: r.respostas,
  };
}

export default function ProvaDetalhe() {
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const idTurma = params.get("turma") ?? "";
  const nomeTurma = params.get("nome") ?? "Turma";
  const sufixo = `turma=${idTurma}&nome=${encodeURIComponent(nomeTurma)}`;
  // sem ?aba= na URL: abre em Gabarito; quando o gabarito já está pronto, vai para Corrigir (ver o carregamento)
  const abaPedida = params.get("aba") as Aba | null;
  const abaInicial = abaPedida ?? "gabarito";

  const [aba, setAba] = useState<Aba>(ABAS.some((a) => a.chave === abaInicial) ? abaInicial : "gabarito");
  const [prova, setProva] = useState<Prova | null>(null);
  const [respostas, setRespostas] = useState<RespostaAluno[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  // gabarito em edição
  const [gab, setGab] = useState<string[]>([]);
  const [valor, setValor] = useState("10");
  const [gabSujo, setGabSujo] = useState(false);
  // assunto de cada questão (banco de questões)
  const [assuntos, setAssuntos] = useState<string[]>([]);
  const [assSujo, setAssSujo] = useState(false);
  const [salvandoGab, setSalvandoGab] = useState(false);

  // cartões
  const [brancos, setBrancos] = useState("5");
  const [paraImprimir, setParaImprimir] = useState<{ numero: number; nome?: string }[] | null>(null);
  const escolha = useEscolhaDeAlunos(id, prova?.alunos ?? []);

  // correção
  const [leitura, setLeitura] = useState<Leitura | null>(null);
  const [salvandoLeitura, setSalvandoLeitura] = useState(false);
  // correção automática: salva sozinho quando a leitura não deixa dúvida
  const [automatico, setAutomatico] = useState(true);
  const [salvandoAuto, setSalvandoAuto] = useState(false);
  const [selo, setSelo] = useState<AvisoScanner | null>(null);
  const [ultimoSalvo, setUltimoSalvo] = useState<{
    numero: number;
    nome: string;
    nota: number;
    respostas: string[];
    recorte: FotoGabarito | null;
  } | null>(null);
  const [rearmar, setRearmar] = useState(0);
  // envio de foto em andamento, por aluno: o próximo salvamento/desfazer do
  // mesmo aluno espera, para uma foto velha nunca chegar depois da nova
  const fotosPendentes = useRef(new Map<number, Promise<void>>());
  const esperarFoto = (numero: number) => fotosPendentes.current.get(numero) ?? Promise.resolve();

  // notas
  const [aberto, setAberto] = useState<number | null>(null);
  const [edicao, setEdicao] = useState<string[] | null>(null);
  const [enviarGeduc, setEnviarGeduc] = useState(false);

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof SemSessao) router.replace("/");
      else setErro(e instanceof Error ? e.message : "Algo deu errado.");
    },
    [router],
  );

  useEffect(() => {
    if (!id) {
      router.replace(idTurma ? `/prova?${sufixo}` : "/turmas");
      return;
    }
    pedir<{ prova: Prova; respostas: RespostaAluno[] }>(`/api/provas/${id}`)
      .then((d) => {
        setProva(d.prova);
        setRespostas(d.respostas);
        setGab(d.prova.gabarito);
        setAssuntos(d.prova.assuntos);
        setValor(formatarNota(d.prova.valor));
        // gabarito já pronto e nenhuma aba pedida: abre direto em Corrigir
        if (!abaPedida && d.prova.gabarito.length > 0 && d.prova.gabarito.every(Boolean)) setAba("corrigir");
      })
      .catch(tratar);
  }, [id, idTurma, sufixo, router, tratar, abaPedida]);

  // impressão: monta as folhas e chama o diálogo do navegador
  useEffect(() => {
    if (!paraImprimir) return;
    const fim = () => setParaImprimir(null);
    window.addEventListener("afterprint", fim);
    const t = setTimeout(() => window.print(), 80);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", fim);
    };
  }, [paraImprimir]);

  // preferência do modo automático (por aparelho)
  useEffect(() => {
    try {
      if (localStorage.getItem("sieg.correcaoAutomatica") === "0") setAutomatico(false);
    } catch {
      /* sem armazenamento: fica o padrão (ligado) */
    }
  }, []);
  function trocarAutomatico(v: boolean) {
    setAutomatico(v);
    try {
      localStorage.setItem("sieg.correcaoAutomatica", v ? "1" : "0");
    } catch {
      /* ignora */
    }
  }

  // selo da câmera e "desfazer" somem sozinhos
  useEffect(() => {
    if (!selo) return;
    const t = setTimeout(() => setSelo(null), 2600);
    return () => clearTimeout(t);
  }, [selo]);
  useEffect(() => {
    if (!ultimoSalvo) return;
    const t = setTimeout(() => setUltimoSalvo(null), 10000);
    return () => clearTimeout(t);
  }, [ultimoSalvo]);

  // aviso some sozinho
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 3200);
    return () => clearTimeout(t);
  }, [aviso]);

  const valorNum = Number(valor.replace(",", ".")) || prova?.valor || 10;
  const porNumero = useMemo(() => new Map(respostas.map((r) => [r.numero, r])), [respostas]);

  function trocarAba(a: Aba) {
    setAba(a);
    setLeitura(null);
    setAberto(null);
    setEdicao(null);
    const u = new URL(window.location.href);
    u.searchParams.set("aba", a);
    window.history.replaceState(null, "", u.toString());
  }

  // ---------------- gabarito ----------------
  async function salvarGabarito() {
    if (!prova) return;
    setSalvandoGab(true);
    setErro("");
    try {
      // assuntos só vão quando mudaram (antes da migração a coluna não existe)
      const limpos = assuntos.map((a) => a.trim().replace(/\s+/g, " "));
      await pedir(`/api/provas/${prova.id}`, "PATCH", {
        gabarito: gab,
        valor: valorNum,
        ...(assSujo ? { assuntos: limpos } : {}),
      });
      setProva({ ...prova, gabarito: gab, valor: valorNum, assuntos: assSujo ? limpos : prova.assuntos });
      if (assSujo) setAssuntos(limpos);
      setGabSujo(false);
      setAssSujo(false);
      setAviso("Gabarito salvo.");
    } catch (e) {
      tratar(e);
    } finally {
      setSalvandoGab(false);
    }
  }

  async function apagarProva() {
    if (!prova || !confirm(`Apagar a prova "${prova.titulo}" e todas as correções?`)) return;
    try {
      await pedir(`/api/provas/${prova.id}`, "DELETE");
      router.replace(`/prova?${sufixo}`);
    } catch (e) {
      tratar(e);
    }
  }

  // ---------------- correção ----------------
  function cartaoLido(r: ResultadoLeitura, confirmada = false, recorte: FotoGabarito | null = null) {
    if (!prova) return;
    const codigo = codigoDaProva(prova.id);

    // automático só com lista de alunos (sem lista, o professor digita o nome)
    if (automatico && prova.alunos.length > 0) {
      const numeroOk = r.paridadeOk && prova.alunos.some((a) => a.numero === r.numero);
      const d = decidir({
        leitura: r,
        confirmada,
        numerosDaLista: prova.alunos.map((a) => a.numero),
        codigoDaProva: codigo,
        jaSalvas: numeroOk ? porNumero.get(r.numero)?.respostas : undefined,
      });
      if (d.acao === "ignorar") {
        const nome = prova.alunos.find((a) => a.numero === r.numero)?.nome ?? "";
        setSelo({ tipo: "info", texto: `Já corrigido: ${primeiroNome(nome)}` });
        return;
      }
      if (d.acao === "salvar") {
        salvarAutomatico(r.numero, r.respostas, recorte);
        return;
      }
      // gabarito de outra prova: não sugere aluno nenhum (o professor escolhe, se for o caso)
      const sugerido = numeroOk && r.codProva === codigo ? r.numero : 0;
      setLeitura({ numero: sugerido, nome: "", avisos: d.motivos, recorte, ...paraConferir(r) });
      return;
    }

    // modo manual: sempre abre o painel para conferir
    const avisos: string[] = [];
    let numero = r.numero;
    if (!r.paridadeOk) {
      numero = 0;
      avisos.push("Não consegui ler o número do cartão — escolha o aluno.");
    } else if (r.codProva !== codigo) {
      avisos.push("Atenção: este cartão parece ser de outra prova.");
    }
    if (numero && !prova.alunos.some((a) => a.numero === numero)) numero = 0;
    if (numero && porNumero.has(numero)) avisos.push("Este aluno já foi corrigido — salvar substitui a leitura anterior.");
    setLeitura({ numero, nome: "", avisos, recorte, ...paraConferir(r) });
  }

  /**
   * Guarda a foto do gabarito depois que as respostas já foram salvas.
   * Não trava a correção: se falhar, só avisa (a nota já está salva).
   */
  function guardarFoto(numero: number, nome: string, recorte: FotoGabarito | null) {
    if (!prova) return;
    if (!recorte) {
      setErro(`A nota de ${primeiroNome(nome)} foi salva, mas sem a foto do gabarito.`);
      return;
    }
    const envio = enviarFoto(prova.id, numero, recorte)
      .catch((e) => {
        if (e instanceof SemSessao) return; // a próxima ação já leva ao login
        setErro(`A nota de ${primeiroNome(nome)} foi salva, mas a foto do gabarito não foi guardada (${e instanceof Error ? e.message : "erro"}).`);
      })
      .finally(() => {
        if (fotosPendentes.current.get(numero) === envio) fotosPendentes.current.delete(numero);
      });
    fotosPendentes.current.set(numero, envio);
  }

  /** Salva sem perguntar (só chega aqui leitura confirmada e sem nenhuma dúvida). */
  async function salvarAutomatico(numero: number, lidas: string[], recorte: FotoGabarito | null) {
    if (!prova) return;
    const nome = prova.alunos.find((a) => a.numero === numero)?.nome ?? "";
    setSalvandoAuto(true);
    setErro("");
    try {
      await esperarFoto(numero);
      await pedir(`/api/provas/${prova.id}/respostas?leitura=nova`, "PUT", { numero, nome, respostas: lidas });
      const nova: RespostaAluno = { numero, nome, respostas: lidas, lidoEm: new Date().toISOString() };
      setRespostas((rs) => [...rs.filter((x) => x.numero !== numero), nova].sort((a, b) => a.numero - b.numero));
      const c = corrigir(gab, lidas, valorNum);
      setSelo({ tipo: "ok", texto: `✓ ${primeiroNome(nome)} — ${formatarNota(c.nota)}` });
      setUltimoSalvo({ numero, nome, nota: c.nota, respostas: lidas, recorte });
      guardarFoto(numero, nome, recorte);
    } catch (e) {
      if (e instanceof SemSessao) {
        router.replace("/");
        return;
      }
      // não salvou: abre o painel com a leitura, para não perder nada
      setErro(e instanceof Error ? e.message : "Não consegui salvar.");
      setLeitura({ numero, nome: "", respostas: lidas, avisos: ["Não consegui salvar sozinho. Confira e toque em Salvar."], recorte });
    } finally {
      setSalvandoAuto(false);
    }
  }

  /** Desfaz o último salvamento automático e abre a leitura para corrigir à mão. */
  async function desfazerUltimo() {
    if (!prova || !ultimoSalvo) return;
    const u = ultimoSalvo;
    setUltimoSalvo(null);
    try {
      await esperarFoto(u.numero);
      await pedir(`/api/provas/${prova.id}/respostas?numero=${u.numero}`, "DELETE");
      setRespostas((rs) => rs.filter((x) => x.numero !== u.numero));
      setLeitura({
        numero: u.numero,
        nome: "",
        respostas: u.respostas,
        recorte: u.recorte,
        avisos: ["Correção desfeita. Ajuste as respostas e salve, ou toque em Ler de novo."],
      });
    } catch (e) {
      tratar(e);
    }
  }

  function proximoAvulso(): number {
    const avulsos = respostas.map((r) => r.numero).filter((n) => n >= 1000);
    return avulsos.length ? Math.max(...avulsos) + 1 : 1000;
  }

  async function salvarLeitura() {
    if (!prova || !leitura) return;
    const semLista = prova.alunos.length === 0;
    if (!semLista && !leitura.numero) {
      setErro("Escolha de qual aluno é este cartão.");
      return;
    }
    if (semLista && !leitura.nome.trim()) {
      setErro("Digite o nome do aluno.");
      return;
    }
    if (leitura.pendentes?.length) {
      setErro("Escolha a resposta das questões com marca fraca (veja a foto).");
      return;
    }
    const numero = semLista ? proximoAvulso() : leitura.numero;
    const nome = semLista ? leitura.nome.trim() : prova.alunos.find((a) => a.numero === numero)?.nome ?? "";
    setSalvandoLeitura(true);
    setErro("");
    try {
      // ?leitura=nova: a foto antiga sai (a desta leitura vai logo em seguida)
      await esperarFoto(numero);
      await pedir(`/api/provas/${prova.id}/respostas?leitura=nova`, "PUT", { numero, nome, respostas: leitura.respostas });
      guardarFoto(numero, nome, leitura.recorte);
      const nova: RespostaAluno = { numero, nome, respostas: leitura.respostas, lidoEm: new Date().toISOString() };
      setRespostas((rs) => [...rs.filter((r) => r.numero !== numero), nova].sort((a, b) => a.numero - b.numero));
      const c = corrigir(gab, leitura.respostas, valorNum);
      setSelo({ tipo: "ok", texto: `✓ ${primeiroNome(nome)} — ${formatarNota(c.nota)}` });
      setUltimoSalvo(null);
      setLeitura(null);
    } catch (e) {
      tratar(e);
    } finally {
      setSalvandoLeitura(false);
    }
  }

  // ---------------- notas ----------------
  async function salvarEdicao(numero: number) {
    if (!prova || !edicao) return;
    const r = porNumero.get(numero);
    if (!r) return;
    try {
      await pedir(`/api/provas/${prova.id}/respostas`, "PUT", { numero, nome: r.nome, respostas: edicao });
      setRespostas((rs) => rs.map((x) => (x.numero === numero ? { ...x, respostas: edicao } : x)));
      setEdicao(null);
      setAviso("Respostas atualizadas.");
    } catch (e) {
      tratar(e);
    }
  }

  async function apagarLeitura(numero: number) {
    if (!prova || !confirm("Descartar a correção deste aluno?")) return;
    try {
      await esperarFoto(numero);
      await pedir(`/api/provas/${prova.id}/respostas?numero=${numero}`, "DELETE");
      setRespostas((rs) => rs.filter((x) => x.numero !== numero));
      setAberto(null);
      setEdicao(null);
    } catch (e) {
      tratar(e);
    }
  }

  const notasDaTurma = useMemo(() => respostas.map((r) => corrigir(gab, r.respostas, valorNum).nota), [respostas, gab, valorNum]);
  const estatisticas = useMemo(() => (prova ? resumirNotas(notasDaTurma, valorNum) : null), [prova, notasDaTurma, valorNum]);
  /** nº do cartão → nome (lista da prova + avulsos) */
  const nomes = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of respostas) m.set(r.numero, r.nome);
    for (const a of prova?.alunos ?? []) m.set(a.numero, a.nome);
    return m;
  }, [prova, respostas]);

  function exportarPlanilha() {
    if (!prova) return;
    try {
      const csv = gerarCsv(planilhaDaProva(prova, gab, valorNum, respostas));
      baixarTexto(`${nomeArquivo(`${prova.titulo} - ${nomeTurma}`)}.csv`, csv);
    } catch {
      setErro("Não consegui gerar a planilha. Tente de novo.");
    }
  }

  async function copiarNotas() {
    if (!prova) return;
    const linhas = ["Nº\tAluno\tAcertos\tNota"];
    const lista = prova.alunos.length
      ? prova.alunos.map((a) => ({ numero: a.numero, nome: a.nome }))
      : respostas.map((r) => ({ numero: r.numero, nome: r.nome }));
    for (const a of lista) {
      const r = porNumero.get(a.numero);
      const c = r ? corrigir(gab, r.respostas, valorNum) : null;
      linhas.push(`${a.numero < 1000 ? a.numero : ""}\t${a.nome}\t${c ? c.acertos : ""}\t${c ? formatarNota(c.nota) : ""}`);
    }
    try {
      await navigator.clipboard.writeText(linhas.join("\n"));
      setAviso("Notas copiadas — cole numa planilha.");
    } catch {
      setErro("Não consegui copiar. Tente de novo.");
    }
  }

  // =================== RENDER ===================

  const trilhaBase = [
    { rotulo: "Turmas", href: "/turmas" },
    { rotulo: nomeTurma, href: `/turma/${idTurma}?nome=${encodeURIComponent(nomeTurma)}` },
    { rotulo: "Provas", href: `/prova?${sufixo}` },
  ];

  if (!prova) {
    return (
      <div className="tela">
        <Topo trilha={trilhaBase} />
        {erro ? (
          <div className="conteudo conteudo-estreito">
            <div className="alerta alerta-erro">{erro}</div>
            <button className="btn btn-fantasma" onClick={() => router.replace(`/prova?${sufixo}`)}>
              Voltar às provas
            </button>
          </div>
        ) : (
          <div className="centro">
            <div className="spinner" />
          </div>
        )}
      </div>
    );
  }

  const marcadas = gab.filter(Boolean).length;
  const gabCompleto = marcadas === prova.numQuestoes;
  const totalAlunos = prova.alunos.length;

  // os 4 números do topo (aba Notas e aba Análise)
  const resumoCards = estatisticas && (
                <div className="resumo-provas">
                  <div className="num-prova">
                    <b>
                      {respostas.length}
                      {totalAlunos > 0 && <small>/{totalAlunos}</small>}
                    </b>
                    <span>corrigidos</span>
                  </div>
                  <div className="num-prova">
                    <b>{formatarNota(Math.round(estatisticas.media * 10) / 10)}</b>
                    <span>média da turma</span>
                  </div>
                  <div className="num-prova" data-alerta={estatisticas.abaixo > 0 || undefined}>
                    <b>{estatisticas.abaixo}</b>
                    <span>abaixo de {formatarNota(mediaDaProva(valorNum))}{valorNum !== 10 ? ` (${formatarNota(MEDIA_ESCOLA)} em 10)` : ""}</span>
                  </div>
                  <div className="num-prova">
                    <b>
                      {formatarNota(estatisticas.maior)}
                      <small> · {formatarNota(estatisticas.menor)}</small>
                    </b>
                    <span>maior · menor</span>
                  </div>
                </div>
  );

  return (
    <>
      <div className="tela nao-imprime">
        <Topo trilha={[...trilhaBase, { rotulo: prova.titulo }]} />

        <nav className="abas" aria-label="Seções da prova">
          <div className="abas-dentro">
            {ABAS.map((a) => (
              <button key={a.chave} aria-pressed={aba === a.chave} data-ativo={aba === a.chave || undefined} onClick={() => trocarAba(a.chave)}>
                {a.rotulo}
                {a.chave === "gabarito" && (gabSujo || assSujo || !gabCompleto) && <span className="ponto" aria-label="pendente" />}
                {a.chave === "notas" && respostas.length > 0 && <span className="cont">{respostas.length}</span>}
              </button>
            ))}
          </div>
        </nav>

        {aviso && (
          <div className="toast" role="status">
            {aviso}
          </div>
        )}

        {/* ======================= GABARITO ======================= */}
        {aba === "gabarito" && (
          <>
            <div className="conteudo">
              <div className="cabeca-secao">
                <div>
                  <h1 className="secao-titulo">Gabarito</h1>
                  <p className="secao-sub">Toque na letra certa de cada questão.</p>
                </div>
              </div>

              <div className="gab-status">
                <div className="gab-barra" aria-hidden="true">
                  <div style={{ width: `${(marcadas / prova.numQuestoes) * 100}%` }} />
                </div>
                <span>
                  <b>{marcadas}</b> de {prova.numQuestoes}
                </span>
                <span className="gab-vale">vale {formatarNota(prova.valor)} pts</span>
              </div>

              {erro && <div className="alerta alerta-erro">{erro}</div>}

              <GradeQuestoes
                valores={gab}
                numAlternativas={prova.numAlternativas}
                modo="gabarito"
                onMudar={(q, v) => {
                  setGab((g) => g.map((x, i) => (i === q ? v : x)));
                  setGabSujo(true);
                }}
              />

              <EditorAssuntos
                assuntos={assuntos}
                onMudar={(novos) => {
                  setAssuntos(novos);
                  setAssSujo(true);
                }}
              />

              <UsarEmOutraTurma idProva={prova.id} idTurmaAtual={idTurma} />

              <button className="btn-perigo" onClick={apagarProva}>
                Apagar esta prova
              </button>
            </div>

            <div className="barra-fixa">
              <div className="dentro">
                <button className="btn" onClick={salvarGabarito} disabled={!(gabSujo || assSujo) || salvandoGab}>
                  {salvandoGab ? "Salvando…" : gabSujo || assSujo ? "Salvar gabarito" : "Gabarito salvo"}
                </button>
              </div>
            </div>
          </>
        )}

        {/* ======================= CARTÕES ======================= */}
        {aba === "cartoes" && (
          <div className="conteudo">
            <h1 className="secao-titulo">Imprimir</h1>
            <p className="secao-sub">Escolha quem faz a prova e onde vai o gabarito.</p>

            {totalAlunos > 0 && <EscolherAlunos alunos={prova.alunos} escolha={escolha} />}

            <section className="secao-impressao">
              <ProvaPdf prova={prova} escolhidos={escolha.escolhidos} />
            </section>

            <section className="secao-impressao">
            <h2>Ou cartão-resposta separado</h2>
            <div className="grade-impressao">
              <div className="opcoes-impressao">
                {totalAlunos > 0 && (
                  <div className="cartao opcao-impressao">
                    <h2>Um por aluno</h2>
                    <p>Cada cartão sai com nome e número — só dos alunos marcados.</p>
                    <button
                      className="btn"
                      disabled={escolha.escolhidos.length === 0}
                      onClick={() => setParaImprimir(escolha.escolhidos.map((a) => ({ numero: a.numero, nome: a.nome })))}
                    >
                      <Icone nome="imprimir" tamanho={20} />
                      {escolha.escolhidos.length === 0
                        ? "Nenhum aluno marcado"
                        : `Imprimir ${escolha.escolhidos.length} ${escolha.escolhidos.length === 1 ? "cartão" : "cartões"}`}
                    </button>
                  </div>
                )}
                <div className="cartao opcao-impressao">
                  <h2>Em branco</h2>
                  <p>{totalAlunos > 0 ? "Para aluno novo ou cartão perdido." : "O aluno escreve o nome."}</p>
                  <div className="linha-brancos">
                    <div className="campo">
                      <label htmlFor="qtd">Quantidade</label>
                      <input id="qtd" inputMode="numeric" value={brancos} onChange={(e) => setBrancos(e.target.value.replace(/\D/g, ""))} />
                    </div>
                    <button
                      className={totalAlunos > 0 ? "btn btn-fantasma" : "btn"}
                      disabled={!Number(brancos)}
                      onClick={() => setParaImprimir(Array.from({ length: Math.min(200, Number(brancos)) }, () => ({ numero: 0 })))}
                    >
                      <Icone nome="imprimir" tamanho={20} />
                      Imprimir
                    </button>
                  </div>
                </div>
                <p className="nota-rodape">Imprima em 100%, sem dobrar o cartão.</p>
              </div>

              <div className="previa-folha" aria-label="Prévia do cartão">
                <FolhaResposta
                  prova={prova}
                  numero={escolha.escolhidos[0]?.numero ?? 0}
                  nome={escolha.escolhidos[0]?.nome}
                />
              </div>
            </div>
            </section>
          </div>
        )}

        {/* ======================= CORRIGIR ======================= */}
        {aba === "corrigir" && (
          <div className="conteudo conteudo-scanner">
            <div className="cabeca-secao">
              <div>
                <h1 className="secao-titulo">Corrigir</h1>
                <p className="secao-sub">
                  {totalAlunos > 0
                    ? `${respostas.length} de ${totalAlunos} corrigidos · aponte a câmera para o gabarito`
                    : `${respostas.length} corrigidos · aponte a câmera para o gabarito`}
                </p>
              </div>
            </div>

            {!gabCompleto && (
              <div className="alerta alerta-info">
                O gabarito ainda não está completo ({marcadas}/{prova.numQuestoes}). Dá para ler os cartões agora — as notas
                se ajustam quando você terminar o gabarito.
              </div>
            )}
            {erro && <div className="alerta alerta-erro">{erro}</div>}

            {totalAlunos > 0 && (
              <label className="opcao-check opcao-auto">
                <input type="checkbox" checked={automatico} onChange={(e) => trocarAutomatico(e.target.checked)} />
                <span>
                  <b>Salvar sozinho</b>
                  <small>
                    {automatico
                      ? "Só passe as provas na frente da câmera. Ela para e pergunta quando tiver dúvida."
                      : "Desligado: cada gabarito lido abre para você conferir e salvar."}
                  </small>
                </span>
              </label>
            )}

            {totalAlunos > 0 && respostas.length >= totalAlunos && prova.alunos.every((a) => porNumero.has(a.numero)) && (
              <div className="alerta alerta-ok" role="status">
                <b>Todos os {totalAlunos} alunos corrigidos.</b>{" "}
                <button className="link-acao" onClick={() => trocarAba("analise")}>
                  Ver a análise
                </button>
              </div>
            )}

            <Scanner
              numQuestoes={prova.numQuestoes}
              numAlternativas={prova.numAlternativas}
              pausado={!!leitura || salvandoAuto}
              onLido={cartaoLido}
              aviso={salvandoAuto ? { tipo: "info", texto: "Salvando…" } : selo}
              rearmar={rearmar}
            />

            {ultimoSalvo && !leitura && (
              <div className="ultimo-salvo" role="status">
                <span>
                  <b>{ultimoSalvo.nome}</b> · nota {formatarNota(ultimoSalvo.nota)}
                </span>
                <button className="link-acao" onClick={desfazerUltimo}>
                  Desfazer
                </button>
              </div>
            )}

            {leitura && (
              <PainelLeitura
                prova={prova}
                gab={gab}
                valor={valorNum}
                leitura={leitura}
                corrigidos={porNumero}
                salvando={salvandoLeitura}
                onMudar={setLeitura}
                onSalvar={salvarLeitura}
                onDescartar={() => {
                  setLeitura(null);
                  setErro("");
                  setRearmar((n) => n + 1);
                }}
              />
            )}
          </div>
        )}

        {/* ======================= NOTAS ======================= */}
        {aba === "notas" && (
          <div className="conteudo">
            <div className="cabeca-secao">
              <div>
                <h1 className="secao-titulo">Notas</h1>
                <p className="secao-sub">
                  {[prova.nomeDisciplina, isoParaBR(prova.dataProva), `vale ${formatarNota(valorNum)}`].filter(Boolean).join(" · ")}
                </p>
              </div>
              {respostas.length > 0 && (
                <div className="acoes-notas">
                  <button className="btn btn-fantasma btn-auto" onClick={copiarNotas}>
                    <Icone nome="copiar" tamanho={20} />
                    Copiar notas
                  </button>
                  <button className="btn btn-fantasma btn-auto" onClick={exportarPlanilha}>
                    Baixar planilha
                  </button>
                  {totalAlunos > 0 && (
                    <button className="btn btn-auto" onClick={() => setEnviarGeduc(true)}>
                      Enviar ao Geduc
                    </button>
                  )}
                </div>
              )}
            </div>

            {enviarGeduc && (
              <EnviarGeduc
                provaId={prova.id}
                valorProva={prova.valor}
                gabaritoCompleto={gabCompleto}
                onFechar={() => setEnviarGeduc(false)}
                onSemSessao={(e) => {
                  if (e instanceof SemSessao) router.replace("/");
                }}
              />
            )}
            {erro && <div className="alerta alerta-erro">{erro}</div>}
            {!gabCompleto && (
              <div className="alerta alerta-info">
                Gabarito incompleto ({marcadas}/{prova.numQuestoes}): as notas contam só as questões com resposta definida.
              </div>
            )}

            {respostas.length === 0 || !estatisticas ? (
              <div className="vazio">
                <span className="vazio-icone">
                  <Icone nome="camera" tamanho={34} />
                </span>
                <h2>Nenhum cartão corrigido</h2>
                <p>Vá em Corrigir e aponte a câmera para os cartões preenchidos.</p>
                <button className="btn btn-auto" onClick={() => trocarAba("corrigir")}>
                  Corrigir agora
                </button>
              </div>
            ) : (
              <>
                {resumoCards}

                <div className="lista-notas">
                  {(totalAlunos > 0
                    ? [
                        ...prova.alunos.map((a) => ({ numero: a.numero, nome: a.nome })),
                        ...respostas.filter((r) => !prova.alunos.some((a) => a.numero === r.numero)),
                      ]
                    : respostas
                  ).map((a) => {
                    const r = porNumero.get(a.numero);
                    const c = r ? corrigir(gab, r.respostas, valorNum) : null;
                    const abertoAqui = aberto === a.numero && r;
                    return (
                      <div className="linha-nota" key={a.numero} data-aberto={abertoAqui || undefined}>
                        <button
                          className="linha-nota-topo"
                          disabled={!r}
                          onClick={() => {
                            setAberto(abertoAqui ? null : a.numero);
                            setEdicao(null);
                          }}
                        >
                          <span className="ordem">{a.numero < 1000 ? a.numero : "•"}</span>
                          <span className="nome">{a.nome}</span>
                          {c ? (
                            <>
                              <span className="acertos">
                                {c.acertos}/{c.validas}
                              </span>
                              <span className="nota" data-baixa={abaixoDaMedia(c.nota, valorNum) || undefined}>
                                {formatarNota(c.nota)}
                              </span>
                            </>
                          ) : (
                            <span className="pendente">não corrigido</span>
                          )}
                        </button>
                        {abertoAqui && r && (
                          <div className="linha-nota-corpo">
                            <FotoGabarito key={r.lidoEm} idProva={prova.id} numero={a.numero} nome={a.nome} />
                            <GradeQuestoes
                              valores={edicao ?? r.respostas}
                              numAlternativas={prova.numAlternativas}
                              modo="respostas"
                              gabarito={gab}
                              onMudar={(q, v) => setEdicao((e) => (e ?? r.respostas).map((x, i) => (i === q ? v : x)))}
                            />
                            <div className="acoes-linha">
                              {edicao && (
                                <button className="btn btn-auto" onClick={() => salvarEdicao(a.numero)}>
                                  Salvar alteração
                                </button>
                              )}
                              <button className="btn-perigo" onClick={() => apagarLeitura(a.numero)}>
                                Descartar correção
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

              </>
            )}
          </div>
        )}

        {/* ======================= ANÁLISE ======================= */}
        {aba === "analise" && (
          <div className="conteudo">
            <div className="cabeca-secao">
              <div>
                <h1 className="secao-titulo">Análise</h1>
                <p className="secao-sub">Como a turma foi na prova e em quais questões mais errou.</p>
              </div>
            </div>
            {!gabCompleto && (
              <div className="alerta alerta-info">
                Gabarito incompleto ({marcadas}/{prova.numQuestoes}): a análise conta só as questões com resposta definida.
              </div>
            )}
            {respostas.length === 0 || !estatisticas ? (
              <div className="vazio">
                <span className="vazio-icone">
                  <Icone nome="camera" tamanho={34} />
                </span>
                <h2>Nenhum cartão corrigido</h2>
                <p>A análise aparece quando houver cartões corrigidos.</p>
                <button className="btn btn-auto" onClick={() => trocarAba("corrigir")}>
                  Corrigir agora
                </button>
              </div>
            ) : (
              <>
                {resumoCards}
                <AnaliseQuestoes
                  gabarito={gab}
                  numAlternativas={prova.numAlternativas}
                  valor={valorNum}
                  respostas={respostas}
                  nomes={nomes}
                  assuntos={prova.assuntos}
                />
                <DistribuicaoNotas notas={notasDaTurma} valor={valorNum} />
              </>
            )}
          </div>
        )}
      </div>

      {/* só aparece no papel */}
      {paraImprimir && (
        <div className="so-impressao">
          {paraImprimir.map((f, i) => (
            <FolhaResposta key={i} className="folha-impressa" prova={prova} numero={f.numero} nome={f.nome} />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Foto do gabarito guardada na correção (para o professor mostrar ao aluno).
 * O link é temporário: pede um novo a cada vez que o aluno é aberto.
 */
function FotoGabarito({ idProva, numero, nome }: { idProva: string; numero: number; nome: string }) {
  const [estado, setEstado] = useState<"carregando" | "sem" | "erro" | string>("carregando");
  const [ampliada, setAmpliada] = useState(false);
  useEffect(() => {
    let vivo = true;
    pedir<{ url: string | null }>(`/api/provas/${idProva}/foto?numero=${numero}`)
      .then((d) => vivo && setEstado(d.url ?? "sem"))
      .catch(() => vivo && setEstado("erro"));
    return () => {
      vivo = false;
    };
  }, [idProva, numero]);

  if (estado === "carregando") return <p className="foto-gabarito-nota">Carregando a foto do gabarito…</p>;
  if (estado === "sem")
    return <p className="foto-gabarito-nota">Sem foto do gabarito (corrigido antes de as fotos serem guardadas).</p>;
  if (estado === "erro") return <p className="foto-gabarito-nota">Não consegui carregar a foto do gabarito.</p>;
  return (
    <figure className="foto-gabarito" data-ampliada={ampliada || undefined}>
      <button type="button" onClick={() => setAmpliada((v) => !v)} aria-label={ampliada ? "Diminuir a foto" : "Ampliar a foto"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={estado} alt={`Gabarito de ${nome}`} />
      </button>
      <figcaption>
        Gabarito lido pela câmera · {ampliada ? "toque para diminuir" : "toque para ampliar"}
      </figcaption>
    </figure>
  );
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] || "Aluno";
}

/** Painel que sobe por cima da câmera com o cartão lido, para conferir e salvar. */
function PainelLeitura({
  prova,
  gab,
  valor,
  leitura,
  corrigidos,
  salvando,
  onMudar,
  onSalvar,
  onDescartar,
}: {
  prova: Prova;
  gab: string[];
  valor: number;
  leitura: Leitura;
  corrigidos: Map<number, RespostaAluno>;
  salvando: boolean;
  onMudar: (l: Leitura) => void;
  onSalvar: () => void;
  onDescartar: () => void;
}) {
  const c = corrigir(gab, leitura.respostas, valor);
  const semLista = prova.alunos.length === 0;
  const aluno = prova.alunos.find((a) => a.numero === leitura.numero);
  // questões para o professor conferir: em branco, 2+ marcas ou marca fraca
  // (calculado da leitura original, para a questão não sumir da lista ao ser corrigida)
  const [conferir] = useState(() =>
    leitura.respostas.map((r, i) => (!r || r === MULTIPLA || leitura.fracas?.[i] ? i : -1)).filter((i) => i >= 0),
  );
  const duvidas = conferir.length;
  const semDecisao = leitura.pendentes ?? [];
  // escolher uma letra (na foto ou na grade) resolve a pendência daquela questão
  const marcar = (q: number, v: string) =>
    onMudar({
      ...leitura,
      respostas: leitura.respostas.map((x, i) => (i === q ? v : x)),
      pendentes: semDecisao.filter((p) => p !== q),
    });
  const pendentes = prova.alunos.filter((a) => !corrigidos.has(a.numero));
  const feitos = prova.alunos.filter((a) => corrigidos.has(a.numero));

  return (
    <div className="painel-leitura" role="dialog" aria-label="Cartão lido">
      <div className="painel-dentro">
        <div className="painel-cabeca">
          <div className="painel-aluno">
            {semLista ? (
              <div className="campo" style={{ margin: 0 }}>
                <label htmlFor="nome-aluno">Aluno</label>
                <input
                  id="nome-aluno"
                  autoFocus
                  placeholder="Nome do aluno"
                  value={leitura.nome}
                  onChange={(e) => onMudar({ ...leitura, nome: e.target.value })}
                />
              </div>
            ) : (
              <div className="campo" style={{ margin: 0 }}>
                <label htmlFor="sel-aluno">{aluno ? `Aluno nº ${aluno.numero}` : "De quem é este cartão?"}</label>
                <select
                  id="sel-aluno"
                  value={leitura.numero || ""}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const avisos = leitura.avisos.filter((a) => !a.startsWith("Este aluno já"));
                    if (corrigidos.has(n)) avisos.push("Este aluno já foi corrigido — salvar substitui a leitura anterior.");
                    onMudar({ ...leitura, numero: n, avisos });
                  }}
                >
                  <option value="" disabled>
                    Escolha o aluno…
                  </option>
                  <optgroup label="A corrigir">
                    {pendentes.map((a) => (
                      <option key={a.numero} value={a.numero}>
                        {a.numero}. {a.nome}
                      </option>
                    ))}
                  </optgroup>
                  {feitos.length > 0 && (
                    <optgroup label="Já corrigidos">
                      {feitos.map((a) => (
                        <option key={a.numero} value={a.numero}>
                          {a.numero}. {a.nome} ✓
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            )}
          </div>
          <div className="painel-nota">
            <b>{formatarNota(c.nota)}</b>
            <span>
              {c.acertos}/{c.validas} acertos
            </span>
          </div>
        </div>

        {leitura.avisos.map((a) => (
          <div className="alerta alerta-info" key={a}>
            {a}
          </div>
        ))}
        {duvidas > 0 && (
          <ConferirNaFoto
            foto={leitura.recorte}
            numQuestoes={prova.numQuestoes}
            numAlternativas={prova.numAlternativas}
            questoes={conferir}
            respostas={leitura.respostas}
            pendentes={semDecisao}
            sugestoes={leitura.sugestoes}
            onEscolher={marcar}
          />
        )}

        <GradeQuestoes
          valores={leitura.respostas}
          numAlternativas={prova.numAlternativas}
          modo="respostas"
          gabarito={gab}
          onMudar={marcar}
        />

        <div className="painel-acoes">
          <button className="btn btn-fantasma" onClick={onDescartar} disabled={salvando}>
            Ler de novo
          </button>
          <button className="btn" onClick={onSalvar} disabled={salvando || semDecisao.length > 0}>
            {salvando
              ? "Salvando…"
              : semDecisao.length > 0
                ? `Escolha ${semDecisao.length === 1 ? "1 questão" : `${semDecisao.length} questões`} acima`
                : "Salvar e próximo"}
          </button>
        </div>
      </div>
    </div>
  );
}
