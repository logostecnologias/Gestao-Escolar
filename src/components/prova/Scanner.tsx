"use client";

/**
 * SCANNER — câmera ao vivo que reconhece o gabarito sozinha (cartão A4 ou
 * bloco no rodapé da prova).
 *
 * Analisa ~8 quadros por segundo numa versão reduzida do vídeo; quando os 4
 * marcadores ficam parados por alguns quadros seguidos, captura o quadro em
 * resolução cheia e lê as bolinhas — DUAS vezes seguidas: a leitura só sai
 * "confirmada" se as duas forem idênticas. Depois de entregar uma leitura, a
 * câmera fica travada até aquela folha sair do quadro (ou ser trocada), para
 * a mesma folha nunca contar duas vezes. Se a câmera não abrir (permissão negada,
 * navegador antigo), sobra o botão de tirar/enviar foto — no iPhone ele abre
 * a câmera nativa.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { encontrarFolha, lerCartao, moldesDaProva, paraCinza, type Ponto, type ResultadoLeitura } from "@/lib/prova/omr";
import { leiturasIguais } from "@/lib/prova/automatico";
import { recortarGabarito, type FotoGabarito } from "@/lib/prova/recorte";
import type { ImagemCinza } from "@/lib/prova/omr";

const MAX_DETECCAO = 720;
const MAX_LEITURA = 1600;
const QUADROS_ESTAVEIS = 3;
const INTERVALO_MS = 120;
/** Leituras seguidas sem duas iguais: desiste e entrega sem confirmar. */
const MAX_TENTATIVAS = 5;
/** Quadros sem folha para considerar que ela saiu do quadro. */
const QUADROS_AUSENTE = 2;
/** Deslocamento (fração do maior lado da imagem) que conta como troca de folha. */
const MOVIMENTO_TROCA = 0.08;

export interface AvisoScanner {
  texto: string;
  tipo: "ok" | "info";
}

function cinzaDe(fonte: CanvasImageSource, w: number, h: number, max: number, canvas: HTMLCanvasElement) {
  const esc = Math.min(1, max / Math.max(w, h));
  const cw = Math.round(w * esc);
  const ch = Math.round(h * esc);
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(fonte, 0, 0, cw, ch);
  return { img: paraCinza(ctx.getImageData(0, 0, cw, ch).data, cw, ch), esc };
}

export function Scanner({
  numQuestoes,
  numAlternativas,
  valorDiscursiva = 0,
  pausado,
  onLido,
  aviso,
  rearmar = 0,
}: {
  numQuestoes: number;
  numAlternativas: number;
  /** valor das discursivas da prova (lê a linha da nota delas, se impressa) */
  valorDiscursiva?: number;
  pausado: boolean;
  /** `confirmada`: duas leituras seguidas deram exatamente o mesmo resultado */
  onLido: (r: ResultadoLeitura, confirmada: boolean, recorte: FotoGabarito | null) => void;
  /** selo por cima do vídeo (ex.: "✓ Ana — 8,5") */
  aviso?: AvisoScanner | null;
  /** mudar este número destrava a câmera para ler de novo a folha que está no quadro */
  rearmar?: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const trabalhoRef = useRef<HTMLCanvasElement | null>(null);
  const estaveisRef = useRef(0);
  const ultimoRef = useRef<Ponto[] | null>(null);
  const pausadoRef = useRef(pausado);
  // leitura dupla: a 1ª leitura fica aqui esperando a 2ª igual
  const candidatoRef = useRef<ResultadoLeitura | null>(null);
  const tentativasRef = useRef(0);
  // trava: depois de entregar, só lê de novo quando a folha sai/troca
  const travadoRef = useRef<Ponto[] | null>(null);
  const ausentesRef = useRef(0);
  const onLidoRef = useRef(onLido);
  const [estado, setEstado] = useState<"abrindo" | "ao-vivo" | "sem-camera">("abrindo");
  const [dica, setDica] = useState("Enquadre o gabarito com os 4 quadrados pretos aparecendo.");
  const [lendoFoto, setLendoFoto] = useState(false);

  pausadoRef.current = pausado;
  onLidoRef.current = onLido;

  useEffect(() => {
    if (rearmar) {
      travadoRef.current = null;
      candidatoRef.current = null;
      tentativasRef.current = 0;
      estaveisRef.current = 0;
    }
  }, [rearmar]);

  const trabalho = useCallback(() => {
    if (!trabalhoRef.current) trabalhoRef.current = document.createElement("canvas");
    return trabalhoRef.current;
  }, []);

  // ---- abrir a câmera ----
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelado = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("sem getUserMedia");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelado) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = videoRef.current!;
        v.srcObject = stream;
        await v.play();
        setEstado("ao-vivo");
      } catch {
        if (!cancelado) setEstado("sem-camera");
      }
    })();
    return () => {
      cancelado = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // ---- desenhar o contorno achado sobre o vídeo ----
  const desenhar = useCallback((cantos: Ponto[] | null, escala: number, cor: string) => {
    const v = videoRef.current;
    const c = overlayRef.current;
    if (!v || !c) return;
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    if (c.width !== cw) c.width = cw;
    if (c.height !== ch) c.height = ch;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, cw, ch);
    if (!cantos || !v.videoWidth) return;
    // o vídeo está em object-fit: cover
    const s = Math.max(cw / v.videoWidth, ch / v.videoHeight);
    const ox = (cw - v.videoWidth * s) / 2;
    const oy = (ch - v.videoHeight * s) / 2;
    const P = cantos.map((p) => ({ x: ox + (p.x / escala) * s, y: oy + (p.y / escala) * s }));
    ctx.lineWidth = 4;
    ctx.strokeStyle = cor;
    ctx.fillStyle = cor + "22";
    ctx.beginPath();
    P.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }, []);

  // ---- laço de detecção ----
  useEffect(() => {
    if (estado !== "ao-vivo") return;
    let parar = false;
    let timer: ReturnType<typeof setTimeout>;
    const moldes = moldesDaProva(numQuestoes, numAlternativas, valorDiscursiva);

    const entregar = (r: ResultadoLeitura, confirmada: boolean, cantos: Ponto[], img: ImagemCinza) => {
      travadoRef.current = cantos;
      candidatoRef.current = null;
      tentativasRef.current = 0;
      estaveisRef.current = 0;
      desenhar(null, 1, "#2f9e62");
      try {
        navigator.vibrate?.(60);
      } catch {
        /* iPhone não vibra pelo navegador */
      }
      // a foto do gabarito sai do MESMO quadro que deu esta leitura
      let recorte: FotoGabarito | null = null;
      try {
        recorte = recortarGabarito(img, r, numQuestoes, numAlternativas, valorDiscursiva);
      } catch {
        recorte = null;
      }
      onLidoRef.current(r, confirmada, recorte);
    };

    const passo = () => {
      if (parar) return;
      const v = videoRef.current;
      if (!pausadoRef.current && v && v.readyState >= 2 && v.videoWidth) {
        const { img, esc } = cinzaDe(v, v.videoWidth, v.videoHeight, MAX_DETECCAO, trabalho());
        const folha = encontrarFolha(img, moldes);
        const lado = Math.max(img.largura, img.altura);
        if (!folha) {
          estaveisRef.current = 0;
          ultimoRef.current = null;
          candidatoRef.current = null;
          tentativasRef.current = 0;
          ausentesRef.current++;
          if (travadoRef.current && ausentesRef.current >= QUADROS_AUSENTE) travadoRef.current = null;
          desenhar(null, esc, "#ffd43b");
          setDica(travadoRef.current ? "Pode passar o próximo." : "Enquadre o gabarito com os 4 quadrados pretos aparecendo.");
        } else {
          ausentesRef.current = 0;
          const trava = travadoRef.current;
          // folha mexeu bastante desde a última leitura: é outra folha (ou foi reposicionada)
          if (trava && folha.cantos.some((p, i) => Math.hypot(p.x - trava[i].x, p.y - trava[i].y) > lado * MOVIMENTO_TROCA)) {
            travadoRef.current = null;
          }
          const ant = ultimoRef.current;
          const parado = !!ant && folha.cantos.every((p, i) => Math.hypot(p.x - ant[i].x, p.y - ant[i].y) < lado * 0.02);
          if (!parado) {
            candidatoRef.current = null;
            tentativasRef.current = 0;
          }
          estaveisRef.current = parado ? estaveisRef.current + 1 : 1;
          ultimoRef.current = folha.cantos;

          if (travadoRef.current) {
            // ainda é a folha que acabou de ser lida
            desenhar(folha.cantos, esc, "#a9c2bc");
            setDica("Lido. Tire esta folha e passe a próxima.");
          } else {
            desenhar(folha.cantos, esc, "#2f9e62");
            setDica("Segure firme…");
            if (estaveisRef.current >= QUADROS_ESTAVEIS) {
              const cheio = cinzaDe(v, v.videoWidth, v.videoHeight, MAX_LEITURA, trabalho());
              const r = lerCartao(cheio.img, numQuestoes, numAlternativas, valorDiscursiva);
              if (r) {
                const cand = candidatoRef.current;
                tentativasRef.current++;
                if (cand && leiturasIguais(cand, r)) {
                  entregar(r, true, folha.cantos, cheio.img);
                } else if (tentativasRef.current >= MAX_TENTATIVAS) {
                  entregar(r, false, folha.cantos, cheio.img);
                } else {
                  candidatoRef.current = r;
                }
              }
            }
          }
        }
      } else if (pausadoRef.current) {
        desenhar(null, 1, "#000");
      }
      timer = setTimeout(passo, INTERVALO_MS);
    };
    passo();
    return () => {
      parar = true;
      clearTimeout(timer);
    };
  }, [estado, numQuestoes, numAlternativas, valorDiscursiva, desenhar, trabalho]);

  // ---- foto (fallback e alternativa) ----
  async function lerArquivo(arq: File) {
    setLendoFoto(true);
    try {
      const bmp = await createImageBitmap(arq);
      const { img } = cinzaDe(bmp, bmp.width, bmp.height, MAX_LEITURA, trabalho());
      bmp.close?.();
      const r = lerCartao(img, numQuestoes, numAlternativas, valorDiscursiva);
      // foto avulsa: uma leitura só — nunca conta como confirmada
      if (r) {
        let recorte: FotoGabarito | null = null;
        try {
          recorte = recortarGabarito(img, r, numQuestoes, numAlternativas, valorDiscursiva);
        } catch {
          recorte = null;
        }
        onLidoRef.current(r, false, recorte);
      }
      else setDica("Não achei o gabarito nessa foto. Fotografe de cima, com os 4 quadrados pretos aparecendo.");
    } catch {
      setDica("Não consegui abrir essa imagem.");
    } finally {
      setLendoFoto(false);
    }
  }

  return (
    <div className="scanner">
      <div className="scanner-visor" data-estado={estado}>
        <video ref={videoRef} playsInline muted autoPlay />
        <canvas ref={overlayRef} className="scanner-overlay" />
        <div className="scanner-guia" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
        {estado === "abrindo" && <div className="scanner-aviso">Abrindo a câmera…</div>}
        {estado === "sem-camera" && (
          <div className="scanner-aviso">
            Não consegui abrir a câmera aqui. Use o botão abaixo para fotografar o gabarito.
          </div>
        )}
        {pausado && estado === "ao-vivo" && <div className="scanner-pausa" />}
        {aviso && (
          <div className="scanner-selo" data-tipo={aviso.tipo} role="status">
            {aviso.texto}
          </div>
        )}
      </div>

      <p className="scanner-dica" aria-live="polite">
        {lendoFoto ? "Lendo a foto…" : dica}
      </p>

      <label className="btn btn-fantasma scanner-foto">
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) lerArquivo(f);
          }}
        />
        Tirar foto / escolher imagem
      </label>
    </div>
  );
}
