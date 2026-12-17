import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ClipboardList, FileText, MessageCircle, PackageMinus, Plus, Printer, Trash2, Undo2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Campo, PageHeader, SEL, StatusBadge, erroMsg } from "@/components/app/kit";
import { gravar, novoId, proximoNumero, useColecao } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { brl, centavos, dataBR, dataHoraBR, linkWhatsApp, somaItens, totalItem } from "@/lib/calc";
import { diaLocal, diaParaISO } from "@/lib/datas";
import { DocumentoOS } from "@/components/app/DocumentoOS";
import { FichaOficina } from "@/components/app/FichaOficina";
import { FotosVistoria } from "@/components/app/FotosVistoria";
import { BadgeAtendimento, ROTULOS_ATENDIMENTO } from "@/components/app/BadgeAtendimento";
import { CampoMoeda } from "@/components/app/CampoMoeda";
import {
  estadosChecklist,
  formasPagamento,
  formasPagamentoOS,
  itensChecklist,
  opcoesGarantia,
  opcoesValidade,
  statusOrcamento,
  statusOS,
  tiposAtendimento,
  type Checklist,
  type Cliente,
  type FormaPagamento,
  type ItemOS,
  type Lancamento,
  type OrdemServico,
  type PagamentoMultiplo,
  type Produto,
  type Usuario,
  type Veiculo,
} from "@/lib/schemas";


export const Route = createFileRoute("/os/$id")({
  validateSearch: (s: Record<string, unknown>): { t?: "orcamento" } => (s["t"] === "orcamento" ? { t: "orcamento" } : {}),
  head: () => meta("Ordem de serviço", "Detalhes da ordem de serviço ou orçamento."),
  component: Editor,
});

type O = Omit<OrdemServico, "id"> & { id: string };
const checkVazio = (): Checklist => ({ itens: {}, combustivel: "1/2", km: 0, tensaoBateria: "", pertences: "", observacoes: "", responsavel: "", dataHora: "", fotos: [] });
const novaOrdem = (id: string): O => ({ id: novoId(), numero: "", tipo: id === "nova-os" ? "os" : "orcamento", clienteId: "", veiculoId: "", status: "Aberta", situacaoOrcamento: "Pendente", emissao: new Date().toISOString(), previsao: "", validadeDias: 30, validade: "30 dias", servicoSolicitado: "", observacoes: "", garantia: "Sem garantia", garantiaDias: 90, tecnico: "", itens: [], descontoGeral: 0, orcamentoOrigemId: "", pago: false, formaPagamento: "", tipoAtendimento: "normal", checklistEntrada: checkVazio() });

const TECNICOS_FIXOS = ["Miguel", "Marcelo", "Eliezer", "Paulo", "Dayane"] as const;

function InputQuantidadeOS({
  valor,
  disabled,
  onChange,
}: {
  valor: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  const [texto, setTexto] = useState(String(valor));

  useEffect(() => {
    const num = Number(texto.replace(",", "."));
    if (num !== valor && !isNaN(valor)) {
      setTexto(String(valor));
    }
  }, [valor]);

  return (
    <Input
      type="text"
      inputMode="decimal"
      disabled={disabled}
      className="w-16 px-1 text-center [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
      value={texto}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const v = e.target.value;
        if (!/^\d*[.,]?\d*$/.test(v)) return;
        setTexto(v);
        const parsed = Number(v.replace(",", "."));
        if (!isNaN(parsed) && parsed > 0) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        const parsed = Number(texto.replace(",", "."));
        if (isNaN(parsed) || parsed <= 0) {
          setTexto("1");
          onChange(1);
        } else {
          setTexto(String(parsed));
          onChange(parsed);
        }
      }}
    />
  );
}

function normalizarTexto(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function bateBusca(alvo: string, busca: string) {
  const tBusca = normalizarTexto(busca);
  if (!tBusca) return true;
  const tAlvo = normalizarTexto(alvo);
  return tBusca.split(" ").filter(Boolean).every((p) => tAlvo.includes(p));
}

const ABAS = [
  { id: "dados", rotulo: "Dados" },
  { id: "itens", rotulo: "Serviços e produtos" },
  { id: "vistoria", rotulo: "Vistoria e fotos" },
  { id: "documento", rotulo: "Documento" },
] as const;
type Aba = (typeof ABAS)[number]["id"];

function Editor() {
  const { id } = Route.useParams();
  const nav = useNavigate();
  const { t } = Route.useSearch();
  const { autor, pode, usuario } = useAuth();
  const { dados: ordens, carregando } = useColecao<OrdemServico>("ordens");
  const { dados: clientes } = useColecao<Cliente>("clientes");
  const { dados: veiculos } = useColecao<Veiculo>("veiculos");
  const { dados: produtos } = useColecao<Produto>("produtos");
  const { dados: usuarios } = useColecao<Usuario>("usuarios");
  const { dados: lancamentos } = useColecao<Lancamento>("lancamentos");
  const novo = id === "nova-os" || id === "novo-orcamento";
  const [o, setO] = useState<O | null>(() => (novo ? novaOrdem(id) : null));
  const carregadoIdRef = useRef<string | null>(null);
  const [forma, setForma] = useState<string>("PIX");
  const [dividir, setDividir] = useState(false);
  const [partes, setPartes] = useState<{ forma: FormaPagamento; valor: number; recebido?: string }[]>([{ forma: "Crédito", valor: 0 }, { forma: "PIX", valor: 0 }]);
  const [vencReceber, setVencReceber] = useState(() => diaLocal(new Date(Date.now() + 30 * 86_400_000).toISOString()));
  const [dataPagamento, setDataPagamento] = useState(() => diaLocal());
  const [buscaCliente, setBuscaCliente] = useState("");
  const [buscaPeca, setBuscaPeca] = useState("");
  const [pecaAtiva, setPecaAtiva] = useState(0);
  const [aba, setAba] = useState<Aba>("dados");
  const [novoServicoItem, setNovoServicoItem] = useState("");

  const [fichaAtiva, setFichaAtiva] = useState(false);

  useEffect(() => {
    if (!fichaAtiva) return;
    const limpar = () => setFichaAtiva(false);
    window.addEventListener("afterprint", limpar, { once: true });
    const t = window.setTimeout(() => window.print(), 150);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", limpar);
    };
  }, [fichaAtiva]);

  function adicionarItemServico(texto: string) {
    const limpo = texto.trim();
    if (!limpo || !o) return;
    const atual = o.servicoSolicitado ? o.servicoSolicitado.trim() : "";
    const novoTexto = atual ? `${atual}\n${limpo}` : limpo;
    up({ servicoSolicitado: novoTexto });
    setNovoServicoItem("");
  }

  function baixarVistoriaPDF() {
    setAba("documento");
    const tituloAntigo = document.title;
    const identificador = `${isOS ? "OS" : "Orcamento"}_${o?.numero || "novo"}${veiculo?.placa ? `_${veiculo.placa}` : ""}`;
    document.title = `Vistoria_${identificador}`;
    window.addEventListener("afterprint", () => { document.title = tituloAntigo; }, { once: true });
    setTimeout(() => {
      const imagens = Array.from(document.querySelectorAll<HTMLImageElement>(".folha-a4 img"));
      void Promise.all(
        imagens.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              }),
        ),
      ).then(() => window.print());
    }, 150);
  }

  useEffect(() => {
    if (novo || carregando || carregadoIdRef.current === id) return;
    const x = ordens.find((r) => r.id === id);
    if (x) {
      setO({ ...x, tipoAtendimento: x.tipoAtendimento ?? "normal", checklistEntrada: x.checklistEntrada ?? checkVazio() });
      if ((formasPagamentoOS as readonly string[]).includes(x.formaPagamento)) setForma(x.formaPagamento);
      carregadoIdRef.current = id;
    }
  }, [id, novo, ordens, carregando]);

  const tipoCarregado = o?.id === id ? o.tipo : undefined;
  useEffect(() => {
    if (!tipoCarregado) return;
    const certo = tipoCarregado === "orcamento" ? "orcamento" : undefined;
    if (t === certo) return;
    const search: { t?: "orcamento" } = certo ? { t: certo } : {};
    void nav({ to: "/os/$id", params: { id }, search, replace: true });
  }, [tipoCarregado, t, id, nav]);

  if (!o) return <p className="text-muted-foreground">{carregando ? "Carregando…" : "Registro não encontrado."}</p>;
  const isOS = o.tipo === "os";
  const salvo = ordens.find((r) => r.id === o.id);
  const subtotal = somaItens(o.itens);
  const total = centavos(subtotal - o.descontoGeral);
  const somaPartes = centavos(partes.reduce((s, p) => s + p.valor, 0));
  const falta = centavos(total - somaPartes);
  const cliente = clientes.find((c) => c.id === o.clienteId);
  const veiculo = veiculos.find((v) => v.id === o.veiculoId);
  const anteriores = o.veiculoId
    ? ordens
        .filter((r) => r.tipo === "os" && r.veiculoId === o.veiculoId && r.id !== o.id && r.status !== "Cancelada")
        .sort((a, b) => b.emissao.localeCompare(a.emissao))
    : [];
  const ultimaOS = anteriores[0];
  const veic = veiculo ? ` ${[veiculo.marca, veiculo.modelo].filter(Boolean).join(" ")}${veiculo.placa ? ` (${veiculo.placa})` : ""}`.trimEnd() : "";
  const mensagemZap = !cliente ? "" : !isOS
    ? `Olá ${cliente.nome}! Adriano Auto Som. Segue o orçamento ${o.numero} para o seu veículo${veic}. Total: ${brl(total)}. Podemos aprovar o serviço?`
    : o.status === "Pronta"
      ? `Olá ${cliente.nome}! Seu veículo${veic} está pronto para retirada na Adriano Auto Som. OS ${o.numero}. Total: ${brl(total)}.`
      : `Olá ${cliente.nome}! Adriano Auto Som. Sobre a OS ${o.numero} do seu veículo${veic}: situação "${o.status}". Total: ${brl(total)}.`;
  const linkZap = salvo ? linkWhatsApp(cliente?.telefone, mensagemZap) : null;
  const up = (p: Partial<O>) => setO({ ...o, ...p });
  const upItem = (idx: number, p: Partial<ItemOS>) => up({ itens: o.itens.map((i, j) => (j === idx ? { ...i, ...p } : i)) });
  const upCheck = (p: Partial<Checklist>) => up({ checklistEntrada: { ...(o.checklistEntrada ?? checkVazio()), ...p } });
  const mudarFotos = (fn: (atual: string[]) => string[]) =>
    setO((cur) => cur && { ...cur, checklistEntrada: { ...(cur.checklistEntrada ?? checkVazio()), fotos: fn(cur.checklistEntrada?.fotos ?? []) } });

  async function salvar(extra: Partial<O> = {}, acao?: "status" | "pagamento", detalhe?: string) {
    if (!o) return false;
    try {
      const numero = o.numero || (await proximoNumero("ordens", isOS ? "OS" : "ORC"));
      const reg = { ...o, ...extra, numero };
      const escritas: any[] = [{ colecao: "ordens", registro: reg, ...(acao ? { acao } : {}), ...(detalhe ? { detalhe } : {}) }];

      // Se a data da OS foi alterada e já houver lançamento financeiro, atualiza a data no Financeiro também
      const vinculados = lancamentos.filter((l) => l.origem === "os" && l.referenciaId === o.id);
      if (salvo && diaLocal(reg.emissao) !== diaLocal(salvo.emissao)) {
        const novoDia = diaLocal(reg.emissao);
        for (const l of vinculados) {
          escritas.push({
            colecao: "lancamentos",
            registro: {
              ...l,
              vencimento: novoDia,
              ...(l.pagoEm ? { pagoEm: diaParaISO(novoDia, l.pagoEm) } : {}),
            },
            detalhe: `Data da OS ${numero} ajustada para ${dataBR(`${novoDia}T12:00:00`)}`,
          });
        }
      }

      await gravar({ autor, escritas });
      setO(reg);
      carregadoIdRef.current = reg.id;
      toast.success(`${numero} salvo`);
      if (novo) {
        const search: { t?: "orcamento" } = reg.tipo === "orcamento" ? { t: "orcamento" } : {};
        void nav({ to: "/os/$id", params: { id: reg.id }, search, replace: true });
      }
      return true;
    } catch (e) { toast.error(erroMsg(e)); return false; }
  }
  async function baixarPecas() {
    if (!o || !salvo) return void toast.error("Salve a OS antes.");
    const pend = o.itens.filter((i) => i.tipo === "produto" && i.produtoId && !i.baixado);
    if (!pend.length) return void toast.info("Nenhuma peça pendente de baixa.");
    try {
      const reg = { ...o, itens: o.itens.map((i) => (pend.includes(i) ? { ...i, baixado: true } : i)) };
      await gravar({ autor, escritas: [{ colecao: "ordens", registro: reg, detalhe: `Baixa de peças da ${o.numero}` }], movimentos: pend.map((i) => ({ produtoId: i.produtoId, delta: -Number(i.quantidade.toFixed(2)), origem: "os" as const, referenciaId: o.id, observacao: `OS ${o.numero}` })) });
      setO(reg); toast.success("Peças baixadas do estoque");
    } catch (e) { toast.error(erroMsg(e)); }
  }
  async function pagar() {
    if (!o || !salvo) return void toast.error("Salve a OS antes.");
    const ehNaoCobrado = forma === "Não cobrado" || total <= 0;
    const ehAReceber = !ehNaoCobrado && forma === "A receber";
    if (ehAReceber && !vencReceber) return void toast.error("Informe o vencimento do valor a receber.");
    try {
      const formaFinal = ehNaoCobrado ? "Não cobrado" : forma;
      const diaEfetivo = dataPagamento || diaLocal(o.emissao) || diaLocal();
      const pagoEm = diaEfetivo === diaLocal() ? new Date().toISOString() : diaParaISO(diaEfetivo);
      // Garante que a emissão da OS acompanhe a data retroativa informada no pagamento
      const emissaoFinal = diaEfetivo !== diaLocal() && diaLocal(o.emissao) === diaLocal()
        ? diaParaISO(diaEfetivo, o.emissao)
        : o.emissao;
      const reg = { ...o, emissao: emissaoFinal, pago: true, formaPagamento: formaFinal, pagamentos: [] };
      const escritas: any[] = [
        {
          colecao: "ordens",
          registro: reg,
          acao: "pagamento",
          detalhe: ehNaoCobrado
            ? `Finalizada ${o.numero} · Não cobrado (${o.tipoAtendimento})`
            : ehAReceber
              ? `${o.numero} lançada a receber · ${brl(total)} · vence ${dataBR(`${vencReceber}T12:00:00`)}`
              : `Pagamento ${o.numero} · ${brl(total)} · ${forma}`,
        },
      ];
      if (ehAReceber) {
        escritas.push({
          colecao: "lancamentos",
          acao: "criar",
          detalhe: `A receber ${o.numero} · ${brl(total)} · ${cliente?.nome ?? ""}`,
          registro: {
            id: novoId(),
            tipo: "receber",
            descricao: `OS ${o.numero} · ${cliente?.nome ?? ""}`,
            valor: total,
            vencimento: vencReceber,
            formaPagamento: "PIX",
            categoria: "Serviços",
            origem: "os",
            referenciaId: o.id,
            clienteId: o.clienteId,
          },
        });
      } else if (!ehNaoCobrado && total > 0) {
        escritas.push({
          colecao: "lancamentos",
          acao: "pagamento",
          detalhe: `Recebido ${o.numero}`,
          registro: {
            id: novoId(),
            tipo: "receber",
            descricao: `OS ${o.numero} · ${cliente?.nome ?? ""}`,
            valor: total,
            vencimento: diaEfetivo,
            pagoEm,
            formaPagamento: forma as FormaPagamento,
            categoria: "Serviços",
            origem: "os",
            referenciaId: o.id,
            baixadoPor: autor.nome,
            clienteId: o.clienteId,
          },
        });
      }
      await gravar({ autor, escritas });
      setO(reg);
      toast.success(ehNaoCobrado ? "OS registrada como Não cobrado" : ehAReceber ? "Lançado no contas a receber" : "Pagamento registrado");
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }

  async function pagarDividido() {
    if (!o || !salvo) return void toast.error("Salve a OS antes.");
    if (partes.some((p) => p.forma === "Dinheiro" && p.recebido && Number(p.recebido) < p.valor)) {
      return void toast.error("O valor entregue em dinheiro deve ser maior ou igual à parte em dinheiro.");
    }
    const pagamentos = partes.map((p) => {
      const item: PagamentoMultiplo = { forma: p.forma, valor: centavos(p.valor) };
      if (p.forma === "Dinheiro" && p.recebido && Number(p.recebido) > 0) item.valorRecebido = Number(p.recebido);
      return item;
    });
    if (pagamentos.some((p) => p.valor <= 0)) return void toast.error("Informe o valor de todas as formas de pagamento.");
    const soma = centavos(pagamentos.reduce((s, p) => s + p.valor, 0));
    if (Math.abs(soma - total) > 0.004) return void toast.error(`A soma das partes (${brl(soma)}) precisa fechar o total da OS (${brl(total)}).`);
    try {
      const diaEfetivo = dataPagamento || diaLocal(o.emissao) || diaLocal();
      const pagoEm = diaEfetivo === diaLocal() ? new Date().toISOString() : diaParaISO(diaEfetivo);
      const emissaoFinal = diaEfetivo !== diaLocal() && diaLocal(o.emissao) === diaLocal()
        ? diaParaISO(diaEfetivo, o.emissao)
        : o.emissao;
      const descricao = pagamentos.map((p) => `${p.forma} ${brl(p.valor)}`).join(" + ");
      const reg = { ...o, emissao: emissaoFinal, pago: true, formaPagamento: descricao, pagamentos };
      const escritas: any[] = [
        { colecao: "ordens", registro: reg, acao: "pagamento", detalhe: `Pagamento ${o.numero} · ${brl(total)} · ${descricao}` },
        ...pagamentos.map((p) => ({
          colecao: "lancamentos",
          acao: "pagamento",
          detalhe: `Recebido ${o.numero} · ${p.forma} · ${brl(p.valor)}`,
          registro: {
            id: novoId(),
            tipo: "receber",
            descricao: `OS ${o.numero} · ${cliente?.nome ?? ""}`,
            valor: p.valor,
            vencimento: diaEfetivo,
            pagoEm,
            formaPagamento: p.forma,
            categoria: "Serviços",
            origem: "os",
            referenciaId: o.id,
            baixadoPor: autor.nome,
            clienteId: o.clienteId,
          },
        })),
      ];
      await gravar({ autor, escritas });
      setO(reg);
      toast.success("Pagamento dividido registrado");
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }

  async function reabrirPagamento() {
    if (!o || !salvo || !ehProprietaria) return;
    if (!confirm(`Reabrir o pagamento da ${o.numero}? O status de pagamento volta para Em aberto.`)) return;
    try {
      const lancamentosVinculados = lancamentos.filter((l) => l.origem === "os" && l.referenciaId === o.id);
      const reg = { ...o, pago: false, formaPagamento: "", pagamentos: [] };
      await gravar({
        autor,
        escritas: [
          {
            colecao: "ordens",
            registro: reg,
            acao: "pagamento",
            detalhe: `Pagamento da ${o.numero} reaberto pela proprietária`,
          },
        ],
        remocoes: lancamentosVinculados.map((l) => ({
          colecao: "lancamentos",
          id: l.id,
          detalhe: `Exclusão de lançamento da OS ${o.numero} por reabertura de pagamento`,
        })),
      });
      setO(reg);
      toast.success("Pagamento reaberto com sucesso");
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }
  async function converter() {
    if (!o || !salvo) return;
    try {
      const numero = await proximoNumero("ordens", "OS");
      const nova = { ...o, id: novoId(), numero, tipo: "os" as const, status: "Aberta" as const, orcamentoOrigemId: o.id, criadoEm: undefined, emissao: new Date().toISOString(), itens: o.itens.map((i) => ({ ...i, baixado: false })) };
      delete (nova as Partial<O>).criadoEm;
      if (!nova.veiculoId) return void toast.error("Selecione o veículo antes de converter.");
      await gravar({ autor, escritas: [
        { colecao: "ordens", registro: { ...o, situacaoOrcamento: "Convertido" }, acao: "status", detalhe: `${o.numero} convertido em ${numero}` },
        { colecao: "ordens", registro: nova },
      ] });
      toast.success(`OS ${numero} criada`);
      void nav({ to: "/os/$id", params: { id: nova.id } });
      setO(null);
    } catch (e) { toast.error(erroMsg(e)); }
  }
  const ehProprietaria = usuario?.perfil === "proprietaria";
  async function excluirOrdem() {
    if (!o || !salvo || (!ehProprietaria && !pode("excluir"))) return;
    const financeiros = lancamentos.filter((l) => l.origem === "os" && l.referenciaId === o.id);
    if (financeiros.length > 0 && !ehProprietaria) {
      toast.error("Esta OS já possui lançamento financeiro vinculado e só pode ser excluída pela proprietária.");
      return;
    }
    const baixadas = o.itens.filter((i) => i.tipo === "produto" && i.produtoId && i.baixado && produtos.some((p) => p.id === i.produtoId));
    const aviso = [
      `Excluir ${isOS ? "a OS" : "o orçamento"} ${o.numero}? Isso não pode ser desfeito.`,
      baixadas.length ? `${baixadas.length} peça(s) baixada(s) voltam para o estoque.` : "",
      financeiros.length ? `${financeiros.length} lançamento(s) financeiro(s) vinculado(s) serão excluídos.` : "",
    ].filter(Boolean).join("\n\n");
    if (!confirm(aviso)) return;
    try {
      await gravar({
        autor,
        remocoes: [
          { colecao: "ordens" as const, id: o.id, detalhe: `${isOS ? "OS" : "Orçamento"} ${o.numero} excluído` },
          ...financeiros.map((l) => ({ colecao: "lancamentos" as const, id: l.id, detalhe: `Lançamento da ${o.numero} excluído` })),
        ],
        movimentos: baixadas.map((i) => ({ produtoId: i.produtoId, delta: Number(i.quantidade.toFixed(2)), origem: "estorno" as const, referenciaId: o.id, observacao: `Exclusão da ${o.numero}` })),
      });
      toast.success(`${o.numero} excluído`);
      void nav({ to: isOS ? "/os" : "/orcamentos" });
    } catch (e) { toast.error(erroMsg(e)); }
  }
  const sugestoesPeca = buscaPeca.trim()
    ? produtos
        .filter((p) => bateBusca(`${p.nome} ${p.marca ?? ""} ${p.codigoBarras ?? ""}`, buscaPeca))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.precoVenda - b.precoVenda)
        .slice(0, 40)
    : [];
  function addProduto(p: Produto) {
    if (!o) return;
    up({ itens: [...o.itens, { id: novoId(), tipo: "produto", produtoId: p.id, descricao: p.nome, quantidade: 1, valorUnitario: p.precoVenda, custoUnitario: p.custo, desconto: 0, baixado: false, garantia: "Sem garantia", tecnico: o.tecnico || "" }] });
    setBuscaPeca("");
    setPecaAtiva(0);
  }
  const ck = o.checklistEntrada ?? checkVazio();
  const abaAtiva: Aba = !isOS && aba === "vistoria" ? "dados" : aba;
  const painel = (a: Aba) => `${abaAtiva === a ? "" : "hidden"} print:hidden`;
  return (
    <div className="space-y-5">
      <div className="nao-imprimir">
        <Link to={isOS ? "/os" : "/orcamentos"} className="mb-2 inline-flex items-center text-sm text-muted-foreground"><ArrowLeft className="mr-1 h-4 w-4" />Voltar</Link>
        <PageHeader titulo={`${isOS ? "OS" : "Orçamento"} ${o.numero || "(nova)"}`} descricao={salvo ? `Criada por ${salvo.criadoPorNome} em ${dataHoraBR(salvo.criadoEm)} · alterada por ${salvo.atualizadoPorNome} em ${dataHoraBR(salvo.atualizadoEm)}` : "Ainda não salva"} acoes={<>
          <Button variant="secondary" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Imprimir</Button>
          <Button variant="secondary" onClick={() => setFichaAtiva(true)}><ClipboardList className="mr-1 h-4 w-4" />Ficha da Oficina</Button>
          <Button variant="secondary" onClick={baixarVistoriaPDF}><FileText className="mr-1 h-4 w-4" />Vistoria PDF</Button>
          {linkZap ? (
            <Button asChild variant="secondary"><a href={linkZap} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" />WhatsApp</a></Button>
          ) : (
            <Button variant="secondary" disabled title={salvo ? "Cliente sem telefone válido" : "Salve antes de enviar"}><MessageCircle className="mr-1 h-4 w-4" />WhatsApp</Button>
          )}
          {!isOS && salvo && o.situacaoOrcamento !== "Convertido" && <Button variant="secondary" onClick={() => void converter()}>Converter em OS</Button>}
          {(ehProprietaria || pode("excluir")) && salvo && <Button variant="destructive" onClick={() => void excluirOrdem()}><Trash2 className="mr-1 h-4 w-4" />Excluir</Button>}
          <Button onClick={() => void salvar()}>Salvar</Button>
        </>} />
        {isOS && <BadgeAtendimento tipo={o.tipoAtendimento} className="mt-2" />}
      </div>
      <div role="tablist" className="nao-imprimir flex gap-1 overflow-x-auto rounded-xl border bg-muted/40 p-1 print:hidden">
        {ABAS.filter((a) => a.id !== "vistoria" || isOS).map((a) => (
          <button
            key={a.id}
            type="button"
            role="tab"
            aria-selected={abaAtiva === a.id}
            onClick={() => setAba(a.id)}
            className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition-all ${abaAtiva === a.id ? "bg-primary font-semibold text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground"}`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>
      <div className={`${painel("dados")} space-y-5`}>
      <section className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Campo rotulo="Cliente">
          <div className="space-y-1">
            <select
              className={SEL}
              value={o.clienteId}
              onChange={(e) => {
                up({ clienteId: e.target.value, veiculoId: "" });
                setBuscaCliente("");
              }}
            >
              <option value="">Selecione…</option>
              {clientes
                .filter((c) => {
                  if (!buscaCliente.trim()) return true;
                  const t = buscaCliente.trim().toLowerCase();
                  const dig = buscaCliente.replace(/\D/g, "");
                  const telDig = (c.telefone || "").replace(/\D/g, "");
                  return c.nome.toLowerCase().includes(t) || (dig.length >= 3 && telDig.includes(dig)) || c.id === o.clienteId;
                })
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.nome || "Sem nome"}</option>
                ))}
            </select>
            <Input
              className="h-7 text-xs"
              placeholder="Puxar por telefone ou nome..."
              value={buscaCliente}
              onChange={(e) => {
                const txt = e.target.value;
                setBuscaCliente(txt);
                const dig = txt.replace(/\D/g, "");
                if (dig.length >= 8) {
                  const achado = clientes.find((c) => (c.telefone || "").replace(/\D/g, "").includes(dig));
                  if (achado && achado.id !== o.clienteId) {
                    up({ clienteId: achado.id, veiculoId: "" });
                  }
                }
              }}
            />
          </div>
        </Campo>
        <Campo rotulo="Veículo"><select className={SEL} value={o.veiculoId} onChange={(e) => up({ veiculoId: e.target.value })}><option value="">{isOS ? "Selecione…" : "(opcional)"}</option>{veiculos.filter((v) => v.clienteId === o.clienteId).map((v) => <option key={v.id} value={v.id}>{v.placa ? `${v.placa} · ` : ""}{[v.marca, v.modelo].filter(Boolean).join(" ") || "Sem modelo"}</option>)}</select></Campo>
        {isOS ? (
          <Campo rotulo="Status"><select className={SEL} value={o.status} onChange={(e) => up({ status: e.target.value as O["status"] })}>{statusOS.map((s) => <option key={s}>{s}</option>)}</select></Campo>
        ) : (
          <Campo rotulo="Situação"><select className={SEL} value={o.situacaoOrcamento} onChange={(e) => up({ situacaoOrcamento: e.target.value as O["situacaoOrcamento"] })}>{statusOrcamento.map((s) => <option key={s}>{s}</option>)}</select></Campo>
        )}
        <Campo rotulo="Técnico"><Input value={o.tecnico} onChange={(e) => up({ tecnico: e.target.value })} /></Campo>
        <Campo rotulo={isOS ? "Data da OS" : "Data do orçamento"}>
          <Input
            type="date"
            max={diaLocal()}
            value={diaLocal(o.emissao)}
            onChange={(e) => {
              if (!e.target.value) return;
              const novaISO = diaParaISO(e.target.value, o.emissao);
              up({ emissao: novaISO });
              setDataPagamento(e.target.value);
            }}
          />
        </Campo>
        {isOS && (
          <Campo rotulo="Tipo de atendimento">
            <select className={SEL} value={o.tipoAtendimento ?? "normal"} onChange={(e) => up({ tipoAtendimento: e.target.value as O["tipoAtendimento"] })}>
              {tiposAtendimento.map((t) => <option key={t} value={t}>{ROTULOS_ATENDIMENTO[t]}</option>)}
            </select>
          </Campo>
        )}
        <Campo rotulo="Previsão"><Input type="date" value={o.previsao} onChange={(e) => up({ previsao: e.target.value })} /></Campo>
        {isOS ? (
          <Campo rotulo="Garantia">
            <select className={SEL} value={o.garantia || "Sem garantia"} onChange={(e) => up({ garantia: e.target.value })}>
              {opcoesGarantia.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </Campo>
        ) : (
          <Campo rotulo="Validade do orçamento">
            <select className={SEL} value={o.validade ?? ""} onChange={(e) => up({ validade: e.target.value })}>
              {!o.validade && <option value="">{o.validadeDias} dias (atual)</option>}
              {opcoesValidade.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </Campo>
        )}
        <div className="space-y-2 sm:col-span-2">
          <label className="text-sm font-medium">Serviço solicitado (digite e aperte Enter para adicionar)</label>
          <div className="flex gap-2">
            <Input
              placeholder="Ex: cadastrar controle, insulfilme G20... (aperte Enter)"
              value={novoServicoItem}
              onChange={(e) => setNovoServicoItem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  adicionarItemServico(novoServicoItem);
                }
              }}
            />
            <Button
              type="button"
              variant="secondary"
              className="shrink-0"
              onClick={() => adicionarItemServico(novoServicoItem)}
            >
              + Adicionar
            </Button>
          </div>
          <Textarea
            rows={4}
            value={o.servicoSolicitado}
            placeholder="Cada linha vira um item organizado no documento..."
            onChange={(e) => up({ servicoSolicitado: e.target.value })}
          />
        </div>
      </section>
      {ultimaOS && (
        <p className="nao-imprimir rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          ⚠️ Este veículo já teve {anteriores.length} {anteriores.length === 1 ? "passagem anterior" : "passagens anteriores"} pela loja. Última OS:{" "}
          <Link to="/os/$id" params={{ id: ultimaOS.id }} className="font-mono font-semibold underline">{ultimaOS.numero}</Link>{" "}
          (Técnico: {ultimaOS.tecnico || "não informado"}, Data: {dataBR(ultimaOS.emissao)})
        </p>
      )}
      <Campo rotulo="Observações"><Textarea value={o.observacoes} onChange={(e) => up({ observacoes: e.target.value })} /></Campo>
      </div>

      {isOS && (
        <div className={painel("vistoria")}>
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 font-display text-lg font-bold">Checklist de entrada do veículo</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {itensChecklist.map((item) => (
              <div key={item} className="flex items-center justify-between gap-2 text-sm">
                <span>{item}</span>
                <select className={`${SEL} w-32`} value={ck.itens[item] ?? ""} onChange={(e) => upCheck({ itens: { ...ck.itens, [item]: e.target.value as (typeof estadosChecklist)[number] } })}>
                  <option value="">—</option>{estadosChecklist.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
            ))}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <Campo rotulo="Combustível"><select className={SEL} value={ck.combustivel} onChange={(e) => upCheck({ combustivel: e.target.value as Checklist["combustivel"] })}>{["Reserva", "1/4", "1/2", "3/4", "Cheio"].map((s) => <option key={s}>{s}</option>)}</select></Campo>
            <Campo rotulo="KM"><Input type="number" value={ck.km} onChange={(e) => upCheck({ km: Number(e.target.value) })} /></Campo>
            <Campo rotulo="Tensão bateria"><Input value={ck.tensaoBateria ?? ""} onChange={(e) => upCheck({ tensaoBateria: e.target.value })} /></Campo>
            <Campo rotulo="Pertences no veículo"><Input value={ck.pertences ?? ""} onChange={(e) => upCheck({ pertences: e.target.value })} /></Campo>
          </div>
          <FotosVistoria
            osId={o.id}
            fotos={ck.fotos ?? []}
            onAdicionar={(novas) => mudarFotos((f) => [...f, ...novas])}
            onRemover={(c) => mudarFotos((f) => f.filter((x) => x !== c))}
          />
          <Button size="sm" variant="secondary" className="mt-3 nao-imprimir" onClick={() => upCheck({ responsavel: autor.nome, dataHora: new Date().toISOString() })}>Assinar checklist</Button>
          {ck.responsavel && <p className="mt-2 text-xs text-muted-foreground">Conferido por {ck.responsavel} em {dataHoraBR(ck.dataHora)}</p>}
        </section>
        </div>
      )}

      <div className={`${painel("itens")} space-y-5`}>
      <section className="rounded-lg border bg-card p-4">
        <h2 className="mb-3 font-display text-lg font-bold">Serviços e peças</h2>
        <datalist id="lista-tecnicos-os">
          {Array.from(new Set([...TECNICOS_FIXOS, ...usuarios.map((u) => u.nome), ...ordens.map((ord) => ord.tecnico), o.tecnico].filter(Boolean))).map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <div className="mb-1 hidden grid-cols-[1fr_170px_60px_110px_100px_110px_100px_36px] gap-2 text-xs font-semibold text-muted-foreground sm:grid">
          <span>Item / Serviço</span>
          <span>Responsável</span>
          <span>Qtd</span>
          <span>Valor unit.</span>
          <span>Desc. (R$)</span>
          <span>Garantia</span>
          <span className="text-right">Total</span>
          <span></span>
        </div>
        <div className="space-y-2">
          {o.itens.map((i, idx) => (
            <div key={i.id} className="grid grid-cols-[1fr_170px_60px_110px_100px_110px_100px_36px] items-center gap-2 text-sm">
              <Input placeholder="Descrição" value={i.descricao} disabled={i.tipo === "produto"} onChange={(e) => upItem(idx, { descricao: e.target.value })} />
              <div className="space-y-1">
                <Input list="lista-tecnicos-os" placeholder={o.tecnico ? `Resp. (${o.tecnico})` : "Responsável"} value={i.tecnico ?? ""} onChange={(e) => upItem(idx, { tecnico: e.target.value })} />
                <div className="nao-imprimir flex flex-wrap gap-1">
                  {TECNICOS_FIXOS.map((nome) => (
                    <button
                      key={nome}
                      type="button"
                      title={i.tecnico === nome ? `Remover ${nome}` : `Definir ${nome} como responsável`}
                      className={`rounded-full border px-1.5 py-0.5 text-[10px] leading-none transition-colors ${i.tecnico === nome ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-accent hover:text-foreground"}`}
                      onClick={() => upItem(idx, { tecnico: i.tecnico === nome ? "" : nome })}
                    >
                      {nome}
                    </button>
                  ))}
                </div>
              </div>
              <InputQuantidadeOS valor={i.quantidade} disabled={i.baixado} onChange={(q) => upItem(idx, { quantidade: q })} />
              <CampoMoeda valor={i.valorUnitario} onValor={(v) => upItem(idx, { valorUnitario: v })} />
              <CampoMoeda
                valor={i.desconto ?? 0}
                onValor={(d) => upItem(idx, { desconto: Math.min(centavos(i.quantidade * i.valorUnitario), Math.max(0, d)) })}
              />
              <select className={SEL} value={i.garantia || "Sem garantia"} onChange={(e) => upItem(idx, { garantia: e.target.value })}>
                {opcoesGarantia.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
              <span className="text-right">
                {brl(totalItem(i))}
                {(i.desconto ?? 0) > 0 && <span className="block text-[10px] text-muted-foreground line-through">{brl(centavos(i.quantidade * i.valorUnitario))}</span>}
                {i.baixado && <span className="block text-[10px] text-success">baixado</span>}
              </span>
              <Button size="icon" variant="ghost" disabled={i.baixado} onClick={() => up({ itens: o.itens.filter((_, j) => j !== idx) })}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </div>
        <div className="nao-imprimir mt-3 flex flex-wrap items-start gap-2">
          <Button size="sm" variant="secondary" onClick={() => up({ itens: [...o.itens, { id: novoId(), tipo: "servico", produtoId: "", descricao: "Mão de obra", quantidade: 1, valorUnitario: 0, custoUnitario: 0, desconto: 0, baixado: false, garantia: "Sem garantia", tecnico: o.tecnico || "" }] })}><Plus className="mr-1 h-4 w-4" />Serviço</Button>
          <div className="relative w-full sm:w-md">
            <Input
              placeholder="Buscar peça ou serviço do estoque (nome, marca ou código)…"
              value={buscaPeca}
              onChange={(e) => { setBuscaPeca(e.target.value); setPecaAtiva(0); }}
              onKeyDown={(e) => {
                if (e.key === "Escape") return void setBuscaPeca("");
                if (!sugestoesPeca.length) return;
                if (e.key === "ArrowDown") { e.preventDefault(); setPecaAtiva((n) => Math.min(n + 1, sugestoesPeca.length - 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setPecaAtiva((n) => Math.max(n - 1, 0)); }
                else if (e.key === "Enter") {
                  e.preventDefault();
                  const p = sugestoesPeca[pecaAtiva];
                  if (p) addProduto(p);
                }
              }}
            />
            {sugestoesPeca.length > 0 && (
              <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border bg-popover shadow">
                {sugestoesPeca.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`block w-full px-3 py-2 text-left text-sm hover:bg-accent ${i === pecaAtiva ? "bg-accent" : ""}`}
                    onMouseEnter={() => setPecaAtiva(i)}
                    onClick={() => addProduto(p)}
                  >
                    <span className="font-semibold">{p.nome}</span>
                    <span> · </span>
                    <strong>{brl(p.precoVenda)}</strong>
                    <span className={p.quantidade <= 0 ? "text-destructive" : "text-muted-foreground"}> · ({p.quantidade} em estoque)</span>
                  </button>
                ))}
              </div>
            )}
            {buscaPeca.trim() && sugestoesPeca.length === 0 && <p className="mt-1 text-xs text-muted-foreground">Nenhum item encontrado.</p>}
          </div>
        </div>
        <div className="mt-4 flex flex-col items-end gap-1 text-sm">
          <span>Subtotal {brl(subtotal)}</span>
          <label className="flex items-center gap-2">Desconto <CampoMoeda className="w-32" valor={o.descontoGeral} onValor={(v) => up({ descontoGeral: v })} /></label>
          <span className="font-display text-2xl font-bold">Total {brl(total)}</span>
          {o.pago && (o.formaPagamento === "A receber" ? (
            <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
              A receber (lançado no Financeiro)
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              {o.formaPagamento === "Não cobrado" || total <= 0 ? "Não cobrado" : `Pago (${o.formaPagamento || "Sim"})`}
            </span>
          ))}
        </div>
      </section>

      {isOS && salvo && (
        <section className="nao-imprimir flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
          <Button variant="secondary" onClick={() => void baixarPecas()}><PackageMinus className="mr-1 h-4 w-4" />Dar baixa nas peças</Button>
          {!o.pago ? (
            <>
              {total > 0 && (
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase text-muted-foreground">Pagamento</span>
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() => {
                      if (!dividir) {
                        const metade = centavos(total / 2);
                        setPartes([
                          { forma: "Crédito", valor: metade },
                          { forma: "PIX", valor: centavos(total - metade) },
                        ]);
                      }
                      setDividir(!dividir);
                    }}
                  >
                    {dividir ? "Voltar para 1 forma única" : "+ Dividir em 2 ou 3 formas"}
                  </button>
                </div>
              )}
              {dividir && total > 0 ? (
                <div className="w-full space-y-2">
                  <div className="space-y-2 rounded-md border border-dashed border-primary/40 bg-primary/5 p-2.5">
                    <p className="text-xs font-medium text-muted-foreground">Dividir pagamento (2 ou 3 formas):</p>
                    {partes.map((p, idx) => (
                      <div key={idx} className="space-y-1 rounded border bg-background p-2 text-xs">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold">{idx + 1}ª Forma:</span>
                          {partes.length > 2 && (
                            <button type="button" className="text-destructive hover:underline" onClick={() => setPartes(partes.filter((_, j) => j !== idx))}>
                              Remover
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-[1fr_100px] gap-1.5">
                          <select
                            aria-label={`Forma ${idx + 1}`}
                            className={SEL}
                            value={p.forma}
                            onChange={(e) => setPartes(partes.map((x, j) => (j === idx ? { ...x, forma: e.target.value as FormaPagamento } : x)))}
                          >
                            {formasPagamento.map((f) => (
                              <option key={f}>{f}</option>
                            ))}
                          </select>
                          <CampoMoeda valor={p.valor} onValor={(v) => setPartes(partes.map((x, j) => (j === idx ? { ...x, valor: v } : x)))} />
                        </div>
                        {p.forma === "Dinheiro" && (
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span>Valor entregue:</span>
                            <Input
                              type="number"
                              placeholder="R$"
                              className="h-7 w-24 text-right text-xs"
                              value={p.recebido ?? ""}
                              onChange={(e) => setPartes(partes.map((x, j) => (j === idx ? { ...x, recebido: e.target.value } : x)))}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                    {partes.length < 3 && (
                      <Button type="button" variant="outline" size="sm" className="w-full text-xs" onClick={() => setPartes([...partes, { forma: "Dinheiro", valor: Math.max(0, falta) }])}>
                        + Adicionar 3ª forma de pagamento
                      </Button>
                    )}
                    <div className="pt-1 text-xs">
                      {Math.abs(falta) <= 0.004 ? (
                        <p className="font-semibold text-emerald-600 dark:text-emerald-400">✓ Soma bateu certinho: {brl(somaPartes)}</p>
                      ) : falta > 0 ? (
                        <p className="font-semibold text-amber-600 dark:text-amber-400">Falta informar: {brl(falta)}</p>
                      ) : (
                        <p className="font-semibold text-destructive">Passou do total em: {brl(-falta)}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <Campo rotulo="Data do pagamento" className="w-44">
                      <Input type="date" value={dataPagamento} onChange={(e) => setDataPagamento(e.target.value)} />
                    </Campo>
                    <Button disabled={Math.abs(falta) > 0.004} onClick={() => void pagarDividido()}>
                      <Wallet className="mr-1 h-4 w-4" />Registrar pagamento {brl(total)}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <Campo rotulo="Forma de pagamento" className="w-48">
                    <select className={SEL} value={forma} onChange={(e) => setForma(e.target.value)}>
                      {formasPagamentoOS.map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                  </Campo>
                  {forma === "A receber" && total > 0 && (
                    <Campo rotulo="Vencimento" className="w-44">
                      <Input type="date" value={vencReceber} onChange={(e) => setVencReceber(e.target.value)} />
                    </Campo>
                  )}
                  {forma !== "A receber" && forma !== "Não cobrado" && total > 0 && (
                    <Campo rotulo="Data do pagamento" className="w-44">
                      <Input type="date" value={dataPagamento} onChange={(e) => setDataPagamento(e.target.value)} />
                    </Campo>
                  )}
                  <Button onClick={() => void pagar()}>
                    <Wallet className="mr-1 h-4 w-4" />
                    {forma === "Não cobrado" || total <= 0
                      ? "Registrar (Não cobrado)"
                      : forma === "A receber"
                        ? `Lançar a receber ${brl(total)}`
                        : `Registrar pagamento ${brl(total)}`}
                  </Button>
                </>
              )}
            </>
          ) : (
            ehProprietaria && (
              <Button variant="ghost" size="sm" onClick={() => void reabrirPagamento()}>
                <Undo2 className="mr-1 h-4 w-4" />Reabrir pagamento
              </Button>
            )
          )}
          {o.status !== "Entregue" && <Button variant="outline" onClick={() => void salvar({ status: "Entregue" }, "status", `${o.numero} entregue ao cliente`)}>Marcar como entregue</Button>}
          {o.status === "Entregue" && (
            <Button
              variant="outline"
              onClick={() => {
                if (!confirm(`Reabrir a ${o.numero}? O status volta para "Em execução".`)) return;
                void salvar({ status: "Em execução" }, "status", `${o.numero} reaberta (Entregue → Em execução)`);
              }}
            >
              <Undo2 className="mr-1 h-4 w-4" />Reabrir OS (voltar para Em execução)
            </Button>
          )}
        </section>
      )}
      </div>

      <div className={fichaAtiva ? "hidden" : abaAtiva === "documento" ? "" : "hidden print:block"}>
        <DocumentoOS o={o} cliente={cliente} veiculo={veiculo} ck={ck} total={total} />
      </div>
      {fichaAtiva && (
        <FichaOficina
          cliente={cliente}
          veiculo={veiculo}
          data={dataBR(o.emissao.length === 10 ? `${o.emissao}T12:00:00` : o.emissao)}
          servicoSolicitado={o.servicoSolicitado}
        />
      )}
    </div>
  );
}
