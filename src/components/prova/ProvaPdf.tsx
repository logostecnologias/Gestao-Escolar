"use client";

/**
 * PROVA EM PDF — o professor sobe a prova dele e baixa um PDF com uma cópia
 * por aluno, cada uma com nome, nº e o bloco de gabarito no rodapé da última
 * página. Tudo acontece no aparelho (o PDF não vai para o servidor).
 */
import { useEffect, useRef, useState } from "react";
import type { Prova } from "@/lib/prova/tipos";
import { MAX_ALUNOS } from "@/lib/prova/layout";
import { Icone } from "@/components/Icone";

type ModPdf = typeof import("@/lib/prova/pdf");

interface Arquivo {
  nome: string;
  bytes: ArrayBuffer;
  info: Awaited<ReturnType<ModPdf["analisarPdf"]>>;
}

const pdfLib = () => import("@/lib/prova/pdf");

function nomeArquivo(prova: Prova): string {
  const base = [prova.titulo, prova.nomeTurma].filter(Boolean).join(" - ");
  return base.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90) + ".pdf";
}

function urlDe(bytes: Uint8Array): string {
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
}

export function ProvaPdf({ prova }: { prova: Prova }) {
  const alunos = prova.alunos.filter((a) => a.numero >= 1 && a.numero <= MAX_ALUNOS);
  const temLista = alunos.length > 0;
  const inputRef = useRef<HTMLInputElement>(null);

  const [arquivo, setArquivo] = useState<Arquivo | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [encolher, setEncolher] = useState(false);
  const [semNome, setSemNome] = useState(temLista ? "2" : "30");
  const [previa, setPrevia] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [pronto, setPronto] = useState<{ url: string; nome: string; copias: number; paginas: number } | null>(null);
  const [erro, setErro] = useState("");

  // prévia: só a última página, na cópia do primeiro aluno
  useEffect(() => {
    if (!arquivo) return;
    let cancelado = false;
    let url: string | null = null;
    (async () => {
      try {
        const { gerarProvasPdf } = await pdfLib();
        const primeiro = alunos[0];
        const bytes = await gerarProvasPdf(
          arquivo.bytes,
          prova,
          [primeiro ? { numero: primeiro.numero, nome: primeiro.nome } : { numero: 0 }],
          { encolher, soUltimaPagina: true },
        );
        if (cancelado) return;
        url = urlDe(bytes);
        setPrevia(url);
      } catch (e) {
        if (!cancelado) setErro(e instanceof Error ? e.message : "Não consegui montar a prévia.");
      }
    })();
    return () => {
      cancelado = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arquivo, encolher]);

  // o PDF gerado fica obsoleto se mudar o arquivo ou as opções
  useEffect(() => {
    setPronto((p) => {
      if (p) URL.revokeObjectURL(p.url);
      return null;
    });
  }, [arquivo, encolher, semNome]);

  async function escolher(f: File) {
    setErro("");
    setAbrindo(true);
    try {
      const bytes = await f.arrayBuffer();
      const { analisarPdf } = await pdfLib();
      const info = await analisarPdf(bytes, prova);
      setPrevia(null);
      setArquivo({ nome: f.name, bytes, info });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui abrir esse PDF.");
    } finally {
      setAbrindo(false);
    }
  }

  async function gerar() {
    if (!arquivo) return;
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
        setErro("Escolha quantas cópias sem nome imprimir.");
        return;
      }
      const bytes = await gerarProvasPdf(arquivo.bytes, prova, copias, { encolher });
      const url = urlDe(bytes);
      const nome = nomeArquivo(prova);
      setPronto({ url, nome, copias: copias.length, paginas: copias.length * arquivo.info.paginas });
      // baixa direto; os botões continuam lá para abrir de novo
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

  const info = arquivo?.info;
  const totalCopias = alunos.length + (Number(semNome) || 0);

  return (
    <div className="grade-impressao">
      <div className="opcoes-impressao">
        <div className="cartao opcao-impressao">
          <h2>Na própria prova</h2>
          <p>
            Envie o PDF da sua prova. Cada aluno recebe uma cópia com o nome e o gabarito para pintar no rodapé da
            última página. O número de páginas não muda.
          </p>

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
                    {info!.paginas} {info!.paginas === 1 ? "página" : "páginas"} · gabarito ocupa{" "}
                    {(info!.alturaBlocoMm / 10).toFixed(1).replace(".", ",")} cm no pé da última
                  </small>
                </span>
                <button className="link-acao" onClick={() => inputRef.current?.click()}>
                  Trocar
                </button>
              </div>

              <label className="opcao-check">
                <input type="checkbox" checked={encolher} onChange={(e) => setEncolher(e.target.checked)} />
                <span>
                  <b>Encolher a última página para abrir espaço</b>
                  <small>Use se a prova vai até o fim da folha e o gabarito ficou por cima de alguma questão.</small>
                </span>
              </label>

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
                  ? `${alunos.length} com nome, na ordem da chamada${Number(semNome) ? `, + ${semNome} sem nome para quem faltar na lista` : ""}.`
                  : "Sem lista de alunos: as cópias saem sem nome e você escolhe o aluno na correção."}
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
        <p className="nota-rodape">
          Na correção, aponte a câmera para o rodapé da última página — os 4 quadrados pretos do gabarito precisam
          aparecer. Pode imprimir em qualquer tamanho de papel, frente e verso, preto e branco.
        </p>
      </div>

      <div className="previa-pdf" aria-label="Prévia da última página">
        {previa ? (
          <>
            <iframe src={`${previa}#toolbar=0&navpanes=0&view=FitH`} title="Prévia da última página" />
            <a className="link-acao" href={previa} target="_blank" rel="noopener">
              Abrir prévia em tela cheia
            </a>
          </>
        ) : (
          <div className="previa-vazia">
            <Icone nome="prova" tamanho={34} />
            <span>{arquivo ? "Montando a prévia…" : "A prévia da última página aparece aqui."}</span>
          </div>
        )}
      </div>
    </div>
  );
}
