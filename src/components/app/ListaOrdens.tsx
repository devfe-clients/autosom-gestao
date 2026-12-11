import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, StatusBadge, Tabela, TD, Vazio } from "./kit";
import { BadgeAtendimento } from "./BadgeAtendimento";
import { useColecao } from "@/lib/db";
import { brl, dataBR, somaItens } from "@/lib/calc";
import type { Cliente, OrdemServico, Veiculo } from "@/lib/schemas";

export function ListaOrdens({ tipo }: { tipo: "os" | "orcamento" }) {
  const { dados } = useColecao<OrdemServico>("ordens");
  const { dados: clientes } = useColecao<Cliente>("clientes");
  const { dados: veiculos } = useColecao<Veiculo>("veiculos");
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("");
  const [aReceber, setAReceber] = useState(false);
  const os = tipo === "os";
  const search: { t?: "orcamento" } = os ? {} : { t: "orcamento" };
  const cli = (id: string) => clientes.find((c) => c.id === id);
  const placa = (id: string) => veiculos.find((v) => v.id === id)?.placa ?? "";
  const lista = dados
    .filter((o) => o.tipo === tipo)
    .filter((o) => !status || (os ? o.status : o.situacaoOrcamento) === status)
    .filter((o) => !aReceber || (o.tipo === "os" && !o.pago && o.status !== "Cancelada"))
    .filter((o) => {
      const termo = busca.trim().toLowerCase();
      if (!termo) return true;
      const c = cli(o.clienteId);
      const digitos = busca.replace(/\D/g, "");
      const telDigitos = (c?.telefone || "").replace(/\D/g, "");
      const texto = `${o.numero} ${c?.nome ?? ""} ${c?.telefone ?? ""} ${placa(o.veiculoId)}`.toLowerCase();
      return (
        texto.includes(termo) ||
        (digitos.length >= 3 && telDigitos.includes(digitos))
      );
    })
    .sort((a, b) => b.numero.localeCompare(a.numero));
  const opcoes = os ? ["Aberta", "Em execução", "Aguardando peça", "Pronta", "Entregue", "Cancelada"] : ["Pendente", "Aprovado", "Reprovado", "Convertido"];
  const pendentes = dados.filter((o) => o.tipo === "os" && !o.pago && o.status !== "Cancelada");
  const totalPendente = pendentes.reduce((s, o) => s + (somaItens(o.itens) - o.descontoGeral), 0);
  return (
    <div className="space-y-4">
      <PageHeader titulo={os ? "Ordens de serviço" : "Orçamentos"} acoes={
        <Button asChild><Link to="/os/$id" params={{ id: os ? "nova-os" : "novo-orcamento" }}><Plus className="mr-1 h-4 w-4" />{os ? "Nova OS" : "Novo orçamento"}</Link></Button>
      } />
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Nº, cliente, telefone ou placa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <Button size="sm" variant={!status && !aReceber ? "default" : "secondary"} onClick={() => { setStatus(""); setAReceber(false); }}>Todas</Button>
        {opcoes.map((s) => <Button key={s} size="sm" variant={status === s ? "default" : "secondary"} onClick={() => { setStatus(s); setAReceber(false); }}>{s}</Button>)}
        {os && (
          <Button
            size="sm"
            variant={aReceber ? "default" : "secondary"}
            className={aReceber ? "" : "border border-amber-500/50 text-amber-600 dark:text-amber-400"}
            onClick={() => { setAReceber(!aReceber); setStatus(""); }}
          >
            A receber ({pendentes.length} · {brl(totalPendente)})
          </Button>
        )}
      </div>
      {lista.length === 0 ? <Vazio>Nenhum registro.</Vazio> : (
        <Tabela cab={["Nº", "Emissão", "Cliente", "Placa", "Total", "Situação", "Pago", ""]}>
          {lista.map((o) => (
            <tr key={o.id} className="hover:bg-muted/40">
              <td className={TD}><Link to="/os/$id" params={{ id: o.id }} search={search} className="font-mono font-semibold text-primary underline-offset-2 hover:underline">{o.numero}</Link></td>
              <td className={TD}>{dataBR(o.emissao)}</td>
              <td className={TD}>
                <div>{cli(o.clienteId)?.nome || "—"}</div>
                {cli(o.clienteId)?.telefone && (
                  <div className="text-xs text-muted-foreground">{cli(o.clienteId)?.telefone}</div>
                )}
              </td>
              <td className={`${TD} font-mono`}>{placa(o.veiculoId) || "—"}</td>
              <td className={TD}>{brl(somaItens(o.itens) - o.descontoGeral)}</td>
              <td className={TD}>
                <div className="flex flex-col items-start gap-1">
                  {os && o.status === "Entregue" && !o.pago ? (
                    <span className="inline-flex items-center rounded-full border border-amber-500/50 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">Entregue (A receber)</span>
                  ) : (
                    <StatusBadge status={os ? o.status : o.situacaoOrcamento} />
                  )}
                  {os && <BadgeAtendimento tipo={o.tipoAtendimento} />}
                </div>
              </td>
              <td className={TD}>
                {o.pago ? (
                  o.formaPagamento === "A receber" ? (
                    <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                      A receber
                    </span>
                  ) : o.formaPagamento === "Não cobrado" || (somaItens(o.itens) - o.descontoGeral) <= 0 ? (
                    "Não cobrado"
                  ) : (
                    "Sim"
                  )
                ) : (
                  "—"
                )}
              </td>
              <td className={`${TD} text-right`}>
                <Button asChild size="icon" variant="ghost" title="Abrir e imprimir">
                  <Link to="/os/$id" params={{ id: o.id }} search={search}>
                    <Printer className="h-4 w-4" />
                  </Link>
                </Button>
              </td>
            </tr>
          ))}
        </Tabela>
      )}
    </div>
  );
}
