"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Marca } from "@/components/Marca";

/** O Geduc aceita o ano letivo como texto livre; oferecemos o atual e os três anteriores. */
const ANO_ATUAL = new Date().getFullYear();
const ANOS = [0, 1, 2, 3].map((n) => String(ANO_ATUAL - n));

export default function Login() {
  const router = useRouter();
  const [cpf, setCpf] = useState("");
  const [senha, setSenha] = useState("");
  const [ano, setAno] = useState(String(new Date().getFullYear()));
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  function formatarCpf(v: string): string {
    const d = v.replace(/\D/g, "").slice(0, 11);
    return d
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
  }

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setCarregando(true);
    try {
      const r = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cpf, senha, ano }),
      });
      const dados = await r.json();
      if (!r.ok) {
        setErro(dados.erro ?? "Não foi possível entrar.");
        return;
      }
      router.push("/turmas");
    } catch {
      setErro("Sem conexão. Verifique a internet e tente de novo.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="login">
      <aside className="login-heroi">
        <Marca tom="giz" tamanho={38} nomeCompleto />
        <div>
          <h2>
            A chamada agora é <span className="risco">um toque</span>.
          </h2>
          <p>
            Frequência, notas, conteúdo — tudo que você faz no Geduc, em um lugar só e no
            seu ritmo.
          </p>
        </div>
        <span className="creditos">Feito para professores, por quem ouve professores.</span>
      </aside>

      <main className="login-painel">
        <div className="marca-topo">
          <Marca tamanho={34} nomeCompleto />
        </div>

        <div style={{ marginBottom: 26 }}>
          <h1 className="secao-titulo">Bem-vindo de volta</h1>
          <p className="secao-sub">Entre com seu acesso do Geduc.</p>
        </div>

        <form onSubmit={entrar}>
          {erro && <div className="alerta alerta-erro">{erro}</div>}

          <div className="campo">
            <label htmlFor="cpf">CPF</label>
            <input
              id="cpf"
              inputMode="numeric"
              autoComplete="username"
              placeholder="000.000.000-00"
              value={cpf}
              onChange={(e) => setCpf(formatarCpf(e.target.value))}
            />
          </div>

          <div className="campo">
            <label htmlFor="senha">Senha do Geduc</label>
            <input
              id="senha"
              type="password"
              autoComplete="current-password"
              placeholder="Sua senha"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          </div>

          <div className="campo">
            <label htmlFor="ano">Ano letivo</label>
            <select id="ano" value={ano} onChange={(e) => setAno(e.target.value)}>
              {ANOS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <button className="btn" type="submit" disabled={carregando} style={{ marginTop: 4 }}>
            {carregando ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </main>
    </div>
  );
}
