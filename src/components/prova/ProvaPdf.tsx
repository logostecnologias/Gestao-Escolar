"use client";

/**
 * PROVA EM PDF — o professor sobe a prova dele e baixa um PDF com uma cópia
 * por aluno, cada uma com nome, nº e o bloco de gabarito na última página.
 *
 * O bloco vai sozinho para o espaço livre mais baixo da última página (a
 * página é desenhada e vira um mapa de tinta — ver lib/prova/espaco.ts). Se
 * não houver espaço, a página é encolhida. O professor pode arrastar o bloco
 * na prévia; a borda fica vermelha se ele cobrir alguma coisa.
 *
 * Tudo acontece no aparelho (o PDF não vai para o servidor).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Prova } from "@/lib/prova/tipos";
import { MAX_ALUNOS } from "@/lib/prova/layout";
import {
  MARGEM_PAPEL,
  TAMANHO_MIN,
  caixaBloco,
  escalaEncolher,
  limitarPosicao,
  posicaoPadrao,
  type InfoPdf,
  type PosicaoBloco,
} from "@/lib/prova/pdf";
import { ContadorTinta, encolherMapa, mapaDeTinta, procurarLugar, type MapaTinta } from "@/lib/prova/espaco";
import { Icone } from "@/components/Icone";

const pdfLib = () => import("@/lib/prova/pdf");
const desenho = () => import("@/lib/prova/desenhar");

/** Resolução do desenho da página (mapa de tinta e prévia). */
const PX_POR_MM = 4;
const MARGEM_BAIXO_AUTO = 6;
const MARGEM_LADOS_AUTO = 10;

interface Arquivo {
  nome: string;
  bytes: ArrayBuffer;
  info: InfoPdf;
  mapa: MapaTinta;
  imagemPagina: string;
  imagemBloco: string;
}

function nomeArquivo(prova: Prova): string {
  const base = [prova.titulo, prova.nomeTurma].filter(Boolean).join(" - ");
  return base.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90) + ".pdf";
}

function lugarAuto(a: Pick<Arquivo, "info" | "mapa">, encolher: boolean, tamanho: number): PosicaoBloco | null {
  const mapa = encolher ? encolherMapa(a.mapa, escalaEncolher(a.info, tamanho)) : a.mapa;
  const c = caixaBloco(a.info, tamanho);
  return procurarLugar(new ContadorTinta(mapa), c.largura, c.altura, {
    margemPapel: MARGEM_PAPEL,
    margemBaixo: MARGEM_BAIXO_AUTO,
    margemLados: MARGEM_LADOS_AUTO,
  });
}

/** `escolhidos`: os alunos marcados para receber cópia com nome (padrão: todos). */
export function ProvaPdf({ prova, escolhidos }: { prova: Prova; escolhidos?: { numero: number; nome: string }[] }) {
  const alunos = (escolhidos ?? prova.alunos).filter((a) => a.numero >= 1 && a.numero <= MAX_ALUNOS);
  const temLista = prova.alunos.length > 0;
  const quais = alunos.map((a) => a.numero).join(",");
  const inputRef = useRef<HTMLInputElement>(null);
  const paginaRef = useRef<HTMLDivElement>(null);
  const pegaRef = useRef<{ dx: number; dy: number } | null>(null);
  const redimRef = useRef<boolean>(false);

  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [encolher, setEncolher] = useState(false);
  const [posicao, setPosicao] = useState<PosicaoBloco | null>(null);
  const [arrasto, setArrasto] = useState<PosicaoBloco | null>(null);
  const [tamanho, setTamanho] = useState(1);
  const [tamanhoArrasto, setTamanhoArrasto] = useState<number | null>(null);
  const [manual, setManual] = useState(false);
  const [aviso, setAviso] = useState("");
  const [semNome, setSemNome] = useState(temLista ? "2" : "30");
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState<{ url: string; nome: string; copias: number; paginas: number } | null>(null);
  const [erro, setErro] = useState("");

  const info = arquivo?.info;
  const tamAtual = tamanhoArrasto ?? tamanho;
  const caixa = info ? caixaBloco(info, tamAtual) : null;

  // mapa de tinta como a página está agora (encolhida ou não)
  const contador = useMemo(() => {
    if (!arquivo) return null;
    return new ContadorTinta(encolher ? encolherMapa(arquivo.mapa, escalaEncolher(arquivo.info, tamanho)) : arquivo.mapa);
  }, [arquivo, encolher, tamanho]);

  const atual = arrasto ?? posicao;
  const cobertas =
    contador && caixa && atual ? contador.contar({ x: atual.x, y: atual.y, largura: caixa.largura, altura: caixa.altura }) : 0;

  // mudou o valor das discursivas: o bloco muda de tamanho — escolher o PDF de novo
  const valorDisc = prova.valorDiscursiva;
  useEffect(() => {
    setArquivo(null);
    setPosicao(null);
  }, [valorDisc]);

  // o PDF gerado fica obsoleto se mudar o arquivo ou as opções
  useEffect(() => {
    setPronto((p) => {
      if (p) URL.revokeObjectURL(p.url);
      return null;
    });
  }, [arquivo, encolher, posicao, tamanho, semNome, quais]);

  async function escolher(f: File) {
    setErro("");
    setAviso("");
    setAbrindo(true);
    try {
      const bytes = await f.arrayBuffer();
      const [{ analisarPdf, gerarPdfBloco }, { desenharPagina }] = await Promise.all([pdfLib(), desenho()]);
      const info = await analisarPdf(bytes, prova);
      const pag = await desenharPagina(bytes, PX_POR_MM);
      const ctx = pag.canvas.getContext("2d")!;
      const px = ctx.getImageData(0, 0, pag.canvas.width, pag.canvas.height);
      const mapa = mapaDeTinta(px.data, px.width, px.height, PX_POR_MM);

      const primeiro = alunos[0];
      const blocoPdf = await gerarPdfBloco(
        prova,
        primeiro ? { numero: primeiro.numero, nome: primeiro.nome } : { numero: 0 },
      );
      const bloco = await desenharPagina(blocoPdf, 10, 0);

      const novo: Arquivo = {
        nome: f.name,
        bytes,
        info,
        mapa,
        imagemPagina: pag.canvas.toDataURL("image/png"),
        imagemBloco: bloco.canvas.toDataURL("image/png"),
      };

      // lugar automático: espaço livre; se não houver, encolhe a página
      const tam = info.tamanhoPadrao;
      let enc = false;
      let lugar = lugarAuto(novo, false, tam);
      if (!lugar) {
        lugar = lugarAuto(novo, true, tam);
        if (lugar) {
          enc = true;
          setAviso("Não havia espaço livre — encolhi a última página.");
        } else {
          setAviso("Não achei espaço livre. Arraste o gabarito para o melhor lugar.");
        }
      }
      setArquivo(novo);
      setTamanho(tam);
      setEncolher(enc);
      setPosicao(lugar ?? posicaoPadrao(info, tam));
      setManual(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui abrir esse PDF.");
    } finally {
      setAbrindo(false);
    }
  }

  function trocarEncolher(v: boolean) {
    setEncolher(v);
    if (!arquivo) return;
    if (!manual) {
      const lugar = lugarAuto(arquivo, v, tamanho);
      setPosicao(lugar ?? posicaoPadrao(arquivo.info, tamanho));
      setAviso(lugar ? "" : "Não achei espaço livre. Arraste o gabarito para o melhor lugar.");
    }
  }

  function voltarAuto() {
    if (!arquivo) return;
    setManual(false);
    let enc = encolher;
    let lugar = lugarAuto(arquivo, enc, tamanho);
    if (!lugar && !enc) {
      lugar = lugarAuto(arquivo, true, tamanho);
      if (lugar) enc = true;
    }
    setEncolher(enc);
    setPosicao(lugar ?? posicaoPadrao(arquivo.info, tamanho));
    setAviso(lugar ? "" : "Não achei espaço livre. Arraste o gabarito para o melhor lugar.");
  }

  // ---- arrastar o bloco na prévia ----
  function mmDoPonteiro(e: React.PointerEvent): PosicaoBloco | null {
    const r = paginaRef.current?.getBoundingClientRect();
    if (!r || !info) return null;
    return { x: ((e.clientX - r.left) / r.width) * info.larguraMm, y: ((e.clientY - r.top) / r.height) * info.alturaMm };
  }

  function limitar(p: PosicaoBloco, t = tamanho): PosicaoBloco {
    return info ? limitarPosicao(p, info, t) : p;
  }

  /** Muda o tamanho. No automático, procura lugar de novo; no manual, mantém o centro. */
  function mudarTamanho(t: number, ancorarCanto = false) {
    if (!arquivo || !posicao) return;
    const novo = Math.round(Math.min(Math.max(t, TAMANHO_MIN), arquivo.info.tamanhoMax) * 100) / 100;
    setTamanho(novo);
    if (!manual && !ancorarCanto) {
      const lugar = lugarAuto(arquivo, encolher, novo);
      setPosicao(lugar ?? limitar(posicaoPadrao(arquivo.info, novo), novo));
      setAviso(lugar ? "" : "Não achei espaço livre nesse tamanho. Arraste o gabarito ou diminua.");
      return;
    }
    const antes = caixaBloco(arquivo.info, tamanho);
    const depois = caixaBloco(arquivo.info, novo);
    const p = ancorarCanto
      ? posicao
      : {
          x: posicao.x + antes.largura / 2 - depois.largura / 2,
          y: posicao.y + antes.altura / 2 - depois.altura / 2,
        };
    setPosicao(limitar(p, novo));
    if (ancorarCanto) setManual(true);
  }

  function soltar(p: PosicaoBloco) {
    setPosicao(p);
    setArrasto(null);
    setManual(true);
    setAviso("");
  }

  async function gerar() {
    if (!arquivo || !posicao) return;
    setErro("");
    setGerando(true);
    try {
      const { gerarProvasPdf } = await pdfLib();
      const extras = Math.min(200, Number(semNome) || 0);
      const copias = [
        ...alunos.map((a) => ({ numero: a.numero, nome: a.nome })),
        ...Array.from({ length: extras }, () => ({ numero: 0 })),
      ];
      if (copias.length === 0) {
        setErro(temLista ? "Marque algum aluno ou escolha cópias extras." : "Escolha quantas cópias imprimir.");
        return;
      }
      const bytes = await gerarProvasPdf(arquivo.bytes, prova, copias, { encolher, posicao, tamanho });
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      const nome = nomeArquivo(prova);
      setPronto({ url, nome, copias: copias.length, paginas: copias.length * arquivo.info.paginas });
      const a = document.createElement("a");
      a.href = url;
      a.download = nome;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui gerar o PDF.");
    } finally {
      setGerando(false);
    }
  }

  const totalCopias = alunos.length + (Number(semNome) || 0);
  const pct = (v: number, total: number) => `${(v / total) * 100}%`;

  return (
    <div className="grade-impressao">
      <div className="opcoes-impressao">
        <div className="cartao opcao-impressao">
          <h2>Na própria prova</h2>
          <p className="orientacao">Envie o PDF da prova e o gabarito entra no rodapé da última página.</p>

          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) escolher(f);
            }}
          />

          {!arquivo ? (
            <button className="btn" disabled={abrindo} onClick={() => inputRef.current?.click()}>
              <Icone nome="prova" tamanho={20} />
              {abrindo ? "Abrindo o PDF…" : "Escolher PDF da prova"}
            </button>
          ) : (
            <>
              <div className="pdf-escolhido">
                <span className="pdf-icone" aria-hidden="true">
                  PDF
                </span>
                <span className="pdf-nome">
                  <b>{arquivo.nome}</b>
                  <small>
                    {info!.paginas} {info!.paginas === 1 ? "página" : "páginas"}
                  </small>
                </span>
                <button className="link-acao" disabled={abrindo} onClick={() => inputRef.current?.click()}>
                  {abrindo ? "Abrindo…" : "Trocar"}
                </button>
              </div>

              <label className="opcao-check">
                <input type="checkbox" checked={encolher} onChange={(e) => trocarEncolher(e.target.checked)} />
                <span>
                  <b>Encolher a última página</b>
                  <small>Se o gabarito cobrir alguma questão.</small>
                </span>
              </label>

              <div className="campo campo-tamanho">
                <label htmlFor="tam-gab">
                  Tamanho do gabarito <b>{Math.round(tamAtual * 100)}%</b>
                </label>
                <div className="passo-num">
                  <button type="button" aria-label="Diminuir" disabled={tamanho <= TAMANHO_MIN} onClick={() => mudarTamanho(tamanho - 0.05)}>
                    −
                  </button>
                  <input
                    id="tam-gab"
                    type="range"
                    min={TAMANHO_MIN}
                    max={info!.tamanhoMax}
                    step={0.05}
                    value={tamanho}
                    onChange={(e) => mudarTamanho(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    aria-label="Aumentar"
                    disabled={tamanho >= info!.tamanhoMax}
                    onClick={() => mudarTamanho(tamanho + 0.05)}
                  >
                    +
                  </button>
                </div>
                <small>Mínimo {Math.round(TAMANHO_MIN * 100)}% — menor que isso a câmera não lê bem.</small>
              </div>

              <div className="linha-brancos">
                <div className="campo">
                  <label htmlFor="sem-nome">{temLista ? "Cópias extras" : "Cópias"}</label>
                  <input
                    id="sem-nome"
                    inputMode="numeric"
                    value={semNome}
                    onChange={(e) => setSemNome(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <button className="btn" disabled={gerando || totalCopias === 0} onClick={gerar}>
                  <Icone nome="imprimir" tamanho={20} />
                  {gerando ? "Gerando…" : `Gerar PDF (${totalCopias} ${totalCopias === 1 ? "cópia" : "cópias"})`}
                </button>
              </div>
              <p className="nota-rodape" style={{ margin: "8px 0 0" }}>
                {temLista
                  ? `${alunos.length} com nome${Number(semNome) ? ` + ${semNome} sem nome` : ""}.`
                  : "Cópias sem nome."}
              </p>

              {pronto && (
                <div className="pdf-pronto" role="status">
                  <span>
                    <b>PDF pronto</b> · {pronto.copias} cópias, {pronto.paginas} páginas
                  </span>
                  <div className="pdf-pronto-acoes">
                    <a className="btn btn-fantasma btn-auto" href={pronto.url} download={pronto.nome}>
                      Baixar
                    </a>
                    <a className="btn btn-fantasma btn-auto" href={pronto.url} target="_blank" rel="noopener">
                      Abrir para imprimir
                    </a>
                  </div>
                </div>
              )}
            </>
          )}

          {erro && (
            <div className="alerta alerta-erro" style={{ marginTop: 12 }}>
              {erro}
            </div>
          )}
        </div>
      </div>

      <div className="previa-pdf" aria-label="Prévia da última página">
        {arquivo && info && atual ? (
          <>
            <div
              className="previa-pagina"
              ref={paginaRef}
              style={{ aspectRatio: `${info.larguraMm} / ${info.alturaMm}` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="previa-conteudo"
                src={arquivo.imagemPagina}
                alt="Última página da prova"
                draggable={false}
                style={encolher ? { transform: `scale(${escalaEncolher(info, tamanho)})` } : undefined}
              />
              <div
                className="previa-bloco"
                tabIndex={0}
                role="group"
                aria-label="Gabarito — arraste para mudar o lugar; use o canto para mudar o tamanho"
                data-cobre={cobertas > 0 || undefined}
                data-arrastando={!!arrasto || tamanhoArrasto !== null || undefined}
                style={{
                  left: pct(atual.x, info.larguraMm),
                  top: pct(atual.y, info.alturaMm),
                  width: pct(caixa!.largura, info.larguraMm),
                }}
                onPointerDown={(e) => {
                  const p = mmDoPonteiro(e);
                  if (!p || !posicao) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pegaRef.current = { dx: p.x - posicao.x, dy: p.y - posicao.y };
                  setArrasto(posicao);
                }}
                onPointerMove={(e) => {
                  const pega = pegaRef.current;
                  const p = pega && mmDoPonteiro(e);
                  if (!pega || !p) return;
                  setArrasto(limitar({ x: p.x - pega.dx, y: p.y - pega.dy }));
                }}
                onPointerUp={() => {
                  if (!pegaRef.current) return;
                  pegaRef.current = null;
                  if (arrasto) soltar(arrasto);
                }}
                onPointerCancel={() => {
                  pegaRef.current = null;
                  setArrasto(null);
                }}
                onKeyDown={(e) => {
                  if (!posicao) return;
                  if (e.key === "+" || e.key === "=") {
                    e.preventDefault();
                    mudarTamanho(tamanho + 0.05);
                    return;
                  }
                  if (e.key === "-") {
                    e.preventDefault();
                    mudarTamanho(tamanho - 0.05);
                    return;
                  }
                  const passo = e.shiftKey ? 5 : 1;
                  const d = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[e.key];
                  if (!d) return;
                  e.preventDefault();
                  soltar(limitar({ x: posicao.x + d[0], y: posicao.y + d[1] }));
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={arquivo.imagemBloco} alt="" draggable={false} />
                <span
                  className="previa-redim"
                  aria-hidden="true"
                  title="Arraste para mudar o tamanho"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    redimRef.current = true;
                    setTamanhoArrasto(tamanho);
                  }}
                  onPointerMove={(e) => {
                    if (!redimRef.current || !posicao || !info) return;
                    const p = mmDoPonteiro(e);
                    if (!p) return;
                    const t = (p.x - posicao.x) / info.blocoLarguraBase;
                    const lim = Math.min(Math.max(t, TAMANHO_MIN), info.tamanhoMax);
                    // não deixa passar da borda do papel
                    const maxPorBorda = Math.min(
                      (info.larguraMm - MARGEM_PAPEL - posicao.x) / info.blocoLarguraBase,
                      (info.alturaMm - MARGEM_PAPEL - posicao.y) / info.blocoAlturaBase,
                    );
                    setTamanhoArrasto(Math.max(TAMANHO_MIN, Math.min(lim, maxPorBorda)));
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    if (!redimRef.current) return;
                    redimRef.current = false;
                    if (tamanhoArrasto !== null) mudarTamanho(tamanhoArrasto, true);
                    setTamanhoArrasto(null);
                  }}
                  onPointerCancel={() => {
                    redimRef.current = false;
                    setTamanhoArrasto(null);
                  }}
                />
              </div>
            </div>
            <p className="previa-status" data-cobre={cobertas > 0 || undefined} aria-live="polite">
              {cobertas > 0 ? "O gabarito está cobrindo parte da prova" : "Gabarito em espaço livre"}
              {manual && (
                <>
                  {" · "}
                  <button className="link-acao" onClick={voltarAuto}>
                    Lugar automático
                  </button>
                </>
              )}
            </p>
            {aviso && <p className="previa-aviso">{aviso}</p>}
            <p className="previa-dica">Arraste o gabarito para mudar o lugar; puxe o canto para mudar o tamanho.</p>
          </>
        ) : (
          <div className="previa-vazia">
            <Icone nome="prova" tamanho={34} />
            <span>{abrindo ? "Procurando espaço na última página…" : "A prévia da última página aparece aqui."}</span>
          </div>
        )}
      </div>
    </div>
  );
}
