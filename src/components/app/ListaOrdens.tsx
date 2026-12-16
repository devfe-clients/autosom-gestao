import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, StatusBadge, Tabela, TD, Vazio } from "./kit";
import { BadgeAtendimento } from "./BadgeAtendimento";
import { AcoesCobranca } from "./AcoesCobranca";
import { useColecao } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { brl, centavos, dataBR, somaItens } from "@/lib/calc";
import { montarPendencias, saldoOS, totalPendencias } from "@/lib/extrato-cobranca";
import type { Cliente, Lancamento, OrdemServico, Veiculo, Venda } from "@/lib/schemas";

export function ListaOrdens({ tipo }: { tipo: "os" | "orcamento" }) {
  const { usuario } = useAuth();
  const ehProprietaria = usuario?.perfil === "proprietaria";
  const { dados } = useColecao<OrdemServico>("ordens");
  const { dados: clientes } = useColecao<Cliente>("clientes");
  const { dados: veiculos } = useColecao<Veiculo>("veiculos");
  const { dados: vendas } = useColecao<Venda>("vendas");
  const { dados: lancamentos, carregando: carregandoLanc } = useColecao<Lancamento>("lancamentos", ehProprietaria);
  const [busca, setBusca] = useState("");
  const [status, setStatus] = useState("");
  const [aReceber, setAReceber] = useState(false);
  const os = tipo === "os";
  const search: { t?: "orcamento" } = os ? {} : { t: "orcamento" };
  const cli = (id: string) => clientes.find((c) => c.id === id);
  const placa = (id: string) => veiculos.find((v) => v.id === id)?.placa ?? "";
  const termo = busca.trim().toLowerCase();
  const digitos = busca.replace(/\D/g, "");
  const telefoneBate = (telefone: string) => digitos.length >= 3 && telefone.replace(/\D/g, "").includes(digitos);
  const filtradas = dados
    .filter((o) => o.tipo === tipo)
    .filter((o) => {
      if (!termo) return true;
      const c = cli(o.clienteId);
      const texto = `${o.numero} ${c?.nome ?? ""} ${c?.telefone ?? ""} ${placa(o.veiculoId)}`.toLowerCase();
      return texto.includes(termo) || telefoneBate(c?.telefone || "");
    });
  const pendentes = filtradas.filter((o) => saldoOS(o, lancamentos) > 0);
  const totalPendente = centavos(pendentes.reduce((s, o) => s + saldoOS(o, lancamentos), 0));
  const lista = filtradas
    .filter((o) => !status || (os ? o.status : o.situacaoOrcamento) === status)
    .filter((o) => !aReceber || saldoOS(o, lancamentos) > 0)
    .sort((a, b) => b.numero.localeCompare(a.numero));
  const opcoes = os ? ["Aberta", "Em execução", "Aguardando peça", "Pronta", "Entregue", "Cancelada"] : ["Pendente", "Aprovado", "Reprovado", "Convertido"];
  const candidatos = new Set(pendentes.map((o) => o.clienteId));
  if (termo) {
    clientes
      .filter((c) => (c.nome || "").toLowerCase().includes(termo) || telefoneBate(c.telefone || ""))
      .forEach((c) => candidatos.add(c.id));
  }
  const devedores = os && ehProprietaria && !carregandoLanc && (termo || aReceber)
    ? clientes
        .filter((c) => candidatos.has(c.id))
        .map((c) => ({ cliente: c, itens: montarPendencias(c.id, { ordens: dados, vendas, veiculos, lancamentos }) }))
        .filter((d) => d.itens.length > 0)
    : [];
  const devedor = devedores.length === 1 ? devedores[0] : undefined;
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
      {devedor && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
          <p className="text-sm">
            <strong>{devedor.cliente.nome}</strong> · {devedor.itens.length} pendência(s) · {brl(totalPendencias(devedor.itens))}
            <span className="block text-xs text-muted-foreground">Extrato: OSs entregues ou faturadas e vendas do balcão</span>
          </p>
          <AcoesCobranca cliente={devedor.cliente} pendencias={devedor.itens} />
        </div>
      )}
      {devedores.length > 1 && <p className="text-xs text-muted-foreground">Há mais de um cliente com pendência. Refine a busca para liberar a cobrança.</p>}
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
                  o.formaPagamento === "A receber" && (!ehProprietaria || saldoOS(o, lancamentos) > 0) ? (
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
