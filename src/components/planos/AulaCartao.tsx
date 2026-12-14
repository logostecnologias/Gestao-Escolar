"use client";

/**
 * Uma aula da semana no plano: o que o plano sugere (ou o que já foi
 * registrado), com Confirmar e enviar / Alterar / Não teve aula.
 *
 * `compacto` (fim da chamada): só a confirmação — Alterar leva ao módulo.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SemSessao, pedir } from "@/lib/prova/http";
import type { AulaVista } from "@/lib/planos/semana";
import { MAX_TEXTO_PLANO, type ItemPlano } from "@/lib/planos/tipos";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function rotuloDia(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DIAS[dia]}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

const OUTRO = "__outro";

interface Conteudo {
  habilidade: string;
  utematica: string;
  objcon: string;
}

export function AulaCartao({
  aula,
  planoId,
  itens,
  habilidades,
  idBimestre,
  onMudou,
  compacto = false,
  linkAlterar,
}: {
  aula: AulaVista;
  planoId: string;
  itens: ItemPlano[];
  habilidades: { codigo: string; texto: string }[];
  idBimestre: string;
  onMudou: () => void;
  compacto?: boolean;
  linkAlterar?: string;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [editando, setEditando] = useState(false);
  const [escolha, setEscolha] = useState("");
  const [campos, setCampos] = useState<Conteudo>({ habilidade: "", utematica: "", objcon: "" });

  const reg = aula.registro;
  const sug = aula.sugestao;

  function falhou(e: unknown) {
    if (e instanceof SemSessao) router.replace("/");
    else setErro(e instanceof Error ? e.message : "Algo deu errado.");
  }

  async function enviar(situacao: "dada" | "outro", itemId: string | null, c: Conteudo) {
    setErro("");
    setAviso("");
    setOcupado("Lançando no Geduc…");
    try {
      const r = await pedir<{ conferido: boolean; mensagem: string }>(`/api/planos/${planoId}/aulas`, "POST", {
        acao: "enviar",
        data: aula.data,
        idBimestre,
        situacao,
        itemId,
        ...c,
      });
      if (!r.conferido) setAviso("O Geduc respondeu, mas não consegui conferir o lançamento. Confira no Geduc ou envie de novo.");
      setEditando(false);
      onMudou();
    } catch (e) {
      falhou(e);
      // o registro pode ter sido gravado antes da falha no Geduc: atualiza
      onMudou();
    } finally {
      setOcupado("");
    }
  }

  async function acao(a: "sem_aula" | "desfazer") {
    if (a === "desfazer" && reg?.enviadoEm && !confirm("Desfazer só tira o registro do SIEG — o que já foi lançado no Geduc continua lá. Desfazer?")) return;
    setErro("");
    setOcupado(a === "sem_aula" ? "Salvando…" : "Desfazendo…");
    try {
      await pedir(`/api/planos/${planoId}/aulas`, "POST", { acao: a, data: aula.data });
      onMudou();
    } catch (e) {
      falhou(e);
    } finally {
      setOcupado("");
    }
  }

  function abrirEditor() {
    if (compacto && linkAlterar) {
      router.push(linkAlterar);
      return;
    }
    const base = reg && reg.situacao !== "sem_aula" ? reg : null;
    const itemId = base ? (base.situacao === "dada" ? base.itemId ?? "" : OUTRO) : sug?.itemId ?? OUTRO;
    setEscolha(itemId || OUTRO);
    setCampos(
      base
        ? { habilidade: base.habilidade, utematica: base.utematica, objcon: base.objcon }
        : sug
          ? { habilidade: sug.habilidade, utematica: sug.utematica, objcon: sug.objcon }
          : { habilidade: aula.geduc.codigo, utematica: aula.geduc.utematica, objcon: aula.geduc.objcon },
    );
    setErro("");
    setEditando(true);
  }

  function escolher(v: string) {
    setEscolha(v);
    const it = itens.find((i) => i.id === v);
    if (it) setCampos({ habilidade: it.habilidade, utematica: it.utematica, objcon: it.objcon });
  }

  const estado = reg ? (reg.situacao === "sem_aula" ? "sem" : reg.enviadoEm ? "enviada" : "pendente") : "nova";
  const tituloItem = (id: string | null) => itens.find((i) => i.id === id)?.titulo ?? "Item removido do plano";

  // o que mostrar no corpo
  let mostrar: (Conteudo & { titulo: string; extra?: string }) | null = null;
  if (reg && reg.situacao !== "sem_aula") {
    mostrar = { ...reg, titulo: reg.situacao === "dada" ? tituloItem(reg.itemId) : "Outro conteúdo (fora do plano)" };
  } else if (!reg && sug && !aula.antesDoInicio) {
    mostrar = { ...sug, titulo: sug.titulo, extra: sug.de > 1 ? `aula ${sug.aula} de ${sug.de}` : undefined };
  }

  const opcoesHab = habilidades.some((h) => h.codigo === campos.habilidade) || !campos.habilidade
    ? habilidades
    : [{ codigo: campos.habilidade, texto: "(fora da lista deste ano)" }, ...habilidades];

  return (
    <div className="aula-plano" data-estado={estado}>
      <div className="aula-topo">
        <span className="dia">{rotuloDia(aula.data)}</span>
        {aula.horarios > 1 && <span className="tag tag-neutra">aula dupla</span>}
        {estado === "enviada" && <span className="tag tag-ok">no Geduc</span>}
        {estado === "pendente" && <span className="tag tag-aviso">não foi ao Geduc</span>}
        {estado === "sem" && <span className="tag tag-neutra">não teve aula</span>}
      </div>

      {mostrar ? (
        <div className="conteudo-aula">
          <span className="item">
            {mostrar.titulo}
            {mostrar.extra && <small>{mostrar.extra}</small>}
          </span>
          <dl>
            <dt>Habilidade BNCC</dt>
            <dd>
              <span className="codigo-bncc">{mostrar.habilidade}</span>
            </dd>
            <dt>Unidade temática</dt>
            <dd>{mostrar.utematica}</dd>
            <dt>Objeto do conhecimento</dt>
            <dd>{mostrar.objcon}</dd>
          </dl>
        </div>
      ) : estado === "nova" ? (
        <p className="secao-sub" style={{ margin: 0 }}>
          {aula.antesDoInicio ? "Antes do início do plano." : "O plano acabou — não há mais itens. Adicione itens no Plano do ano ou lance outro conteúdo."}
        </p>
      ) : null}

      {estado === "nova" && aula.geduc.lancado && (
        <div className="aviso-geduc">
          Já tem conteúdo no Geduc neste dia ({aula.geduc.codigo || "sem habilidade"}). Enviar substitui.
        </div>
      )}

      {erro && <div className="alerta alerta-erro">{erro}</div>}
      {aviso && <div className="alerta alerta-info">{aviso}</div>}

      {editando ? (
        <div className="editor-aula">
          <div className="campo">
            <label htmlFor={`esc-${aula.data}`}>O que foi dado</label>
            <select id={`esc-${aula.data}`} value={escolha} onChange={(e) => escolher(e.target.value)}>
              {itens.map((it, i) => (
                <option key={it.id} value={it.id}>
                  {i + 1}. {it.titulo}
                </option>
              ))}
              <option value={OUTRO}>Outro conteúdo (não segue o plano)</option>
            </select>
            {escolha === OUTRO && <span className="dica-campo">Vai ao Geduc, mas o plano não anda.</span>}
          </div>
          <div className="campo">
            <label htmlFor={`hab-${aula.data}`}>Habilidade BNCC</label>
            <select
              id={`hab-${aula.data}`}
              value={campos.habilidade}
              onChange={(e) => setCampos((c) => ({ ...c, habilidade: e.target.value }))}
            >
              {!campos.habilidade && <option value="">Escolha…</option>}
              {opcoesHab.map((h) => (
                <option key={h.codigo} value={h.codigo}>
                  {h.codigo} — {h.texto.length > 90 ? `${h.texto.slice(0, 90)}…` : h.texto}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor={`ut-${aula.data}`}>Unidade temática</label>
            <textarea
              id={`ut-${aula.data}`}
              maxLength={MAX_TEXTO_PLANO}
              value={campos.utematica}
              onChange={(e) => setCampos((c) => ({ ...c, utematica: e.target.value }))}
            />
          </div>
          <div className="campo">
            <label htmlFor={`obj-${aula.data}`}>Objeto do conhecimento</label>
            <textarea
              id={`obj-${aula.data}`}
              maxLength={MAX_TEXTO_PLANO}
              value={campos.objcon}
              onChange={(e) => setCampos((c) => ({ ...c, objcon: e.target.value }))}
            />
          </div>
          <div className="campos-lado">
            <button className="btn btn-fantasma" disabled={!!ocupado} onClick={() => setEditando(false)}>
              Cancelar
            </button>
            <button
              className="btn"
              disabled={!!ocupado || !campos.habilidade || !campos.utematica.trim() || !campos.objcon.trim()}
              onClick={() => enviar(escolha === OUTRO ? "outro" : "dada", escolha === OUTRO ? null : escolha, campos)}
            >
              {ocupado || "Enviar ao Geduc"}
            </button>
          </div>
        </div>
      ) : (
        <div className="acoes-aula">
          {estado === "nova" && mostrar && sug && (
            <button className="btn" disabled={!!ocupado} onClick={() => enviar("dada", sug.itemId, sug)}>
              {ocupado || "Confirmar e enviar"}
            </button>
          )}
          {estado === "pendente" && reg && (
            <button className="btn btn-ocre" disabled={!!ocupado} onClick={() => enviar(reg.situacao === "outro" ? "outro" : "dada", reg.itemId, reg)}>
              {ocupado || "Enviar de novo"}
            </button>
          )}
          {estado !== "sem" && (
            <button className="btn btn-fantasma" disabled={!!ocupado} onClick={abrirEditor}>
              Alterar
            </button>
          )}
          {estado === "nova" && !compacto && (
            <button className="btn btn-fantasma" disabled={!!ocupado} onClick={() => acao("sem_aula")}>
              Não teve aula
            </button>
          )}
          {estado !== "nova" && !compacto && (
            <button className="btn btn-fantasma" disabled={!!ocupado} onClick={() => acao("desfazer")}>
              Desfazer
            </button>
          )}
        </div>
      )}
    </div>
  );
}
