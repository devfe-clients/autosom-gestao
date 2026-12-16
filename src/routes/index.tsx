import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Car,
  Clock,
  FileSpreadsheet,
  Package,
  Plus,
  Printer,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FechamentoCaixaImpressao } from "@/components/app/FechamentoCaixaImpressao";
import { PageHeader, Stat, StatusBadge, Tabela, TD } from "@/components/app/kit";
import { useColecao } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { brl, centavos, dataBR, somaItens } from "@/lib/calc";
import { atendimentosDoPeriodo, hojeLocal, pago, restante, resumoVendas } from "@/lib/financeiro";
import type { Cliente, Lancamento, OrdemServico, Produto, Venda, Veiculo } from "@/lib/schemas";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Painel — Adriano Auto Som" },
      { name: "description", content: "Cockpit e visão geral da operação da Adriano Auto Som." },
      { property: "og:title", content: "Painel — Adriano Auto Som" },
      { property: "og:description", content: "Cockpit e visão geral da operação da Adriano Auto Som." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Painel,
});

function Painel() {
  const { pode } = useAuth();
  const { dados: produtos } = useColecao<Produto>("produtos");
  const { dados: ordens } = useColecao<OrdemServico>("ordens");
  const { dados: clientes } = useColecao<Cliente>("clientes");
  const { dados: veiculos } = useColecao<Veiculo>("veiculos");
  const { dados: lancamentos } = useColecao<Lancamento>("lancamentos");
  const { dados: vendas } = useColecao<Venda>("vendas");

  const verFinanceiro = pode("financeiro");
  const mesAtual = new Date().toISOString().slice(0, 7);

  // Filtros operacionais
  const pecasBaixas = produtos.filter((p) => p.quantidade <= p.estoqueMinimo);
  const emAtendimento = ordens.filter(
    (o) => o.tipo === "os" && !["Entregue", "Cancelada"].includes(o.status),
  );
  const orcamentosPendentes = ordens.filter(
    (o) => o.tipo === "orcamento" && o.situacaoOrcamento === "Pendente",
  );

  // Métricas do mês (apenas empresa e para quem tem permissão)
  const lancamentosMes = lancamentos.filter((l) => {
    const ref = l.vencimento || l.dataUltimoPagamento || l.pagoEm || "";
    return ref.startsWith(mesAtual);
  });

  const recebidoMes = lancamentosMes
    .filter((l) => l.tipo === "receber")
    .reduce((s, l) => s + pago(l), 0);

  const aReceberMes = lancamentosMes
    .filter((l) => l.tipo === "receber")
    .reduce((s, l) => s + restante(l), 0);

  const aPagarMes = lancamentosMes
    .filter((l) => l.tipo === "pagar")
    .reduce((s, l) => s + restante(l), 0);

  // Resumo do dia (fuso local com seletor de data retroativa)
  const hoje = hojeLocal();
  const [dataCaixa, setDataCaixa] = useState(hoje);
  const ehHoje = dataCaixa === hoje;
  const resumoHoje = resumoVendas(lancamentos, ordens, vendas, dataCaixa, dataCaixa);
  const atendimentosHoje = atendimentosDoPeriodo(ordens, vendas, lancamentos, dataCaixa, dataCaixa);
  const semPagarHoje = atendimentosHoje.filter(
    (a) => a.situacao === "A receber",
  );
  const totalSemPagarHoje = centavos(semPagarHoje.reduce((s, a) => s + a.total, 0));

  // Auxiliares para nomes
  const getCliente = (id: string) => clientes.find((c) => c.id === id)?.nome ?? "—";
  const getVeiculo = (id: string) => {
    const v = veiculos.find((x) => x.id === id);
    if (!v) return "—";
    return `${v.marca} ${v.modelo} (${v.placa})`;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Painel de controle"
        descricao="Cockpit geral da oficina — Adriano Auto Som"
      />

      {/* 1. Barra de Ações Rápidas (Atalhos principais) */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-border/70 bg-card/60 p-3 shadow-sm backdrop-blur">
        <Button asChild className="gap-1.5 shadow-sm">
          <Link to="/os/$id" params={{ id: "nova-os" }}>
            <Plus className="h-4 w-4" />
            Nova OS
          </Link>
        </Button>

        <Button asChild variant="outline" className="gap-1.5">
          <Link to="/os/$id" params={{ id: "novo-orcamento" }} search={{ t: "orcamento" }}>
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            Novo Orçamento
          </Link>
        </Button>

        <Button asChild variant="outline" className="gap-1.5">
          <Link to="/pdv">
            <ShoppingCart className="h-4 w-4 text-primary" />
            PDV / Balcão
          </Link>
        </Button>

        <Button asChild variant="outline" className="gap-1.5">
          <Link to="/bipagem">
            <Barcode className="h-4 w-4 text-primary" />
            Bipar Entrada / Preço
          </Link>
        </Button>

        <Button asChild variant="ghost" className="gap-1.5 ml-auto">
          <Link to="/estoque">
            <Package className="h-4 w-4" />
            Estoque ({produtos.length})
          </Link>
        </Button>
      </div>

      {/* 2. Indicadores Operacionais */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat
          rotulo="Carros no pátio"
          valor={emAtendimento.length}
          detalhe={`${emAtendimento.filter((o) => o.status === "Em execução").length} em execução agora`}
          tom={emAtendimento.length > 0 ? "ok" : "padrao"}
          icone={<Car className="h-4 w-4 text-primary" />}
        />

        <Stat
          rotulo="Orçamentos pendentes"
          valor={orcamentosPendentes.length}
          detalhe="Aguardando aprovação do cliente"
          tom={orcamentosPendentes.length > 0 ? "alerta" : "padrao"}
          icone={<Clock className="h-4 w-4 text-amber-500" />}
        />

        <Stat
          rotulo="Estoque baixo"
          valor={pecasBaixas.length}
          detalhe={
            pecasBaixas.length > 0
              ? `${pecasBaixas.length} peças abaixo do mínimo`
              : "Nenhum item em falta"
          }
          tom={pecasBaixas.length > 0 ? "perigo" : "ok"}
          icone={<AlertTriangle className="h-4 w-4 text-destructive" />}
        />
      </div>

      {/* Hoje na empresa / Fechamento de Caixa do dia (Dona / Gestão) */}
      {verFinanceiro && (
        <>
          <FechamentoCaixaImpressao
            periodo={{ de: dataCaixa, ate: dataCaixa }}
            resumo={resumoHoje}
            atendimentos={atendimentosHoje}
            semPagar={semPagarHoje}
            clientes={clientes}
            veiculos={veiculos}
          />
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold tracking-wide">
                {ehHoje ? "Hoje na Empresa" : `Caixa do dia ${dataBR(dataCaixa)}`}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="date"
                max={hoje}
                value={dataCaixa}
                onChange={(e) => setDataCaixa(e.target.value || hoje)}
                className="h-8 w-36 text-xs"
                title="Escolha o dia para ver ou fechar o caixa"
              />
              {!ehHoje && (
                <Button size="sm" variant="secondary" className="h-8 text-xs" onClick={() => setDataCaixa(hoje)}>
                  Voltar para Hoje
                </Button>
              )}
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={() => window.print()} title="Imprimir fechamento deste dia">
                <Printer className="h-3.5 w-3.5" />
                Imprimir fechamento
              </Button>
              <Button asChild variant="ghost" size="sm" className="h-8 text-xs">
                <Link to="/financeiro">
                  Ver no Financeiro
                  <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat rotulo="Bruto (entrou)" valor={brl(resumoHoje.bruto)} detalhe={`${resumoHoje.qtd} OS/vendas pagas`} />
            <Stat rotulo="Peças (custo)" valor={brl(resumoHoje.custo)} detalhe={`Venda: ${brl(resumoHoje.pecas)}`} />
            <Stat rotulo="Serviços" valor={brl(resumoHoje.servicos)} />
            <Stat rotulo="Líquido (lucro)" valor={brl(resumoHoje.liquido)} detalhe="Bruto − custo das peças" tom="ok" />
            <Stat rotulo="Sem pagar" valor={brl(totalSemPagarHoje)} detalhe={`${semPagarHoje.length} em aberto`} tom="alerta" />
          </div>
          {Object.keys(resumoHoje.formas).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              {Object.entries(resumoHoje.formas)
                .sort((a, b) => b[1] - a[1])
                .map(([f, v]) => (
                  <span key={f} className="rounded-md border bg-muted/30 px-2 py-1">
                    <strong>{f}:</strong> {brl(v)}
                  </span>
                ))}
            </div>
          )}
        </div>
        </>
      )}

      {/* 3. Indicadores Financeiros do Mês (Dona / Gestão) */}
      {verFinanceiro && (
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-primary" />
              <h2 className="text-base font-bold tracking-wide">Movimentação da Empresa no Mês</h2>
            </div>
            <Button asChild variant="ghost" size="sm" className="text-xs">
              <Link to="/financeiro">
                Ver financeiro completo
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <span>Recebido (mês)</span>
                <TrendingUp className="h-4 w-4" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {brl(recebidoMes)}
              </p>
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                <span>A receber</span>
                <Clock className="h-4 w-4" />
              </div>
              <p className="mt-2 text-2xl font-bold text-amber-600 dark:text-amber-400">
                {brl(aReceberMes)}
              </p>
            </div>

            <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                <span>A pagar</span>
                <TrendingDown className="h-4 w-4" />
              </div>
              <p className="mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">
                {brl(aPagarMes)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4. Lista de Carros no Pátio (OS em andamento) */}
      <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wrench className="h-5 w-5 text-primary" />
            <h2 className="text-base font-bold tracking-wide">
              Veículos no Pátio ({emAtendimento.length})
            </h2>
          </div>
          <Button asChild variant="outline" size="sm" className="text-xs">
            <Link to="/os">Ver todas as OS</Link>
          </Button>
        </div>

        {emAtendimento.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border py-8 text-center">
            <Car className="mx-auto h-10 w-10 text-muted-foreground/40" />
            <p className="mt-2 font-medium text-muted-foreground">Pátio livre no momento</p>
            <p className="text-xs text-muted-foreground">
              Nenhuma ordem de serviço em andamento. Clique em "Nova OS" para iniciar um
              atendimento.
            </p>
          </div>
        ) : (
          <Tabela cab={["Nº", "Emissão", "Cliente", "Veículo", "Status", "Total", "Ação"]}>
            {emAtendimento.map((o) => (
              <tr key={o.id} className="hover:bg-muted/40 transition-colors">
                <td className={TD}>
                  <span className="font-mono font-bold text-primary">{o.numero}</span>
                </td>
                <td className={TD}>{dataBR(o.emissao)}</td>
                <td className={`${TD} font-medium`}>{getCliente(o.clienteId)}</td>
                <td className={TD}>{getVeiculo(o.veiculoId)}</td>
                <td className={TD}>
                  <StatusBadge status={o.status} />
                </td>
                <td className={`${TD} font-semibold`}>
                  {brl(somaItens(o.itens) - (o.descontoGeral || 0))}
                </td>
                <td className={TD}>
                  <Button asChild size="sm" variant="ghost" className="h-8 gap-1 px-2.5 text-xs">
                    <Link to="/os/$id" params={{ id: o.id }}>
                      Abrir
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </Button>
                </td>
              </tr>
            ))}
          </Tabela>
        )}
      </div>

      {/* 5. Alerta de Reposição de Estoque (Apenas se houver itens baixos) */}
      {pecasBaixas.length > 0 && (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/5 p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              <h2 className="text-base font-bold">Peças que precisam de reposição urgente</h2>
            </div>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="border-destructive/30 text-xs text-destructive hover:bg-destructive/10"
            >
              <Link to="/estoque">Ir para o estoque</Link>
            </Button>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {pecasBaixas.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-destructive/20 bg-background/80 p-3 text-xs shadow-xs"
              >
                <div>
                  <p className="font-semibold text-foreground">{p.nome}</p>
                  <p className="font-mono text-muted-foreground">
                    {p.codigoBarras || p.marca || "Sem cód."}
                  </p>
                </div>
                <div className="text-right">
                  <span className="rounded-md bg-destructive/15 px-2 py-0.5 font-bold text-destructive">
                    {p.quantidade} {p.unidade}
                  </span>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    Mín: {p.estoqueMinimo}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
