import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { MessageCircle, PackageCheck, Pencil, Plus, Trash2, Undo2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Campo, PageHeader, SEL, StatusBadge, Tabela, TD, Vazio, erroMsg } from "@/components/app/kit";
import { gravar, novoId, proximoNumero, useColecao } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { brl, centavos, dataBR, hojeISO, linkWhatsApp } from "@/lib/calc";
import { formasPagamento, type Compra, type Fornecedor, type Produto, type Lancamento, type Movimento } from "@/lib/schemas";

export const Route = createFileRoute("/compras")({
  head: () => meta("Compras", "Pedidos a fornecedores e recebimento de mercadorias."),
  component: Compras,
});

type ItemF = { produtoId: string; quantidade: string; custoUnitario: string };
type ParcelaF = { valor: string; vencimento: string };
type FormC = { fornecedorId: string; notaFiscal: string; vencimento: string; formaPagamento: string; itens: ItemF[]; parcelas: ParcelaF[] };
type FormF = { id?: string; nome: string; cnpj: string; telefone: string; contato: string; categoria: string };

const FORN_VAZIO: FormF = { nome: "", cnpj: "", telefone: "", contato: "", categoria: "" };

function somarDias(iso: string, dias: number) {
  if (!iso) return "";
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + dias);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dividir(total: number, n: number, primeiro: string): ParcelaF[] {
  const qtd = Math.min(Math.max(Math.floor(n) || 1, 1), 24);
  const base = Math.floor((total / qtd) * 100) / 100;
  return Array.from({ length: qtd }, (_, i) => ({
    valor: (i === qtd - 1 ? Math.round((total - base * (qtd - 1)) * 100) / 100 : base).toFixed(2),
    vencimento: somarDias(primeiro, 30 * i),
  }));
}

function lancamentosCompra(c: Compra) {
  const boletos: { valor: number; vencimento: string }[] = c.parcelas?.length
    ? c.parcelas
    : [{ valor: c.total, vencimento: c.vencimento || hojeISO() }];
  return boletos.map((b, idx) => ({
    colecao: "lancamentos" as const,
    registro: {
      id: novoId(),
      tipo: "pagar",
      descricao: `Compra ${c.numero} · ${c.fornecedorNome}${boletos.length > 1 ? ` · boleto ${idx + 1}/${boletos.length}` : ""}`,
      valor: b.valor,
      vencimento: b.vencimento,
      formaPagamento: c.formaPagamento,
      categoria: "Compras de mercadoria",
      origem: "compra",
      referenciaId: c.id,
    },
  }));
}

function BuscaProduto({ produtos, valor, onEscolher }: { produtos: Produto[]; valor: string; onEscolher: (id: string) => void }) {
  const atual = produtos.find((p) => p.id === valor);
  const [texto, setTexto] = useState("");
  const [aberto, setAberto] = useState(false);
  const termo = texto.trim().toLowerCase();
  const achados = produtos
    .filter((p) => !termo || `${p.nome} ${p.codigoBarras} ${p.marca ?? ""}`.toLowerCase().includes(termo))
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .slice(0, 30);
  return (
    <div className="relative">
      <Input
        placeholder="Digite para buscar o produto…"
        value={aberto ? texto : (atual?.nome ?? texto)}
        onFocus={() => { setTexto(""); setAberto(true); }}
        onChange={(e) => { setTexto(e.target.value); setAberto(true); }}
        onBlur={() => setAberto(false)}
      />
      {aberto && (
        <ul className="absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-popover p-1 text-sm shadow-md">
          {achados.length === 0 ? (
            <li className="px-2 py-1.5 text-muted-foreground">Nenhum produto encontrado</li>
          ) : achados.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="w-full rounded px-2 py-1.5 text-left hover:bg-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onEscolher(p.id); setAberto(false); }}
              >
                {p.nome}<span className="ml-2 text-xs text-muted-foreground">{p.quantidade} {p.unidade}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Compras() {
  const { autor, pode } = useAuth();
  const { dados } = useColecao<Compra>("compras");
  const { dados: fornecedores } = useColecao<Fornecedor>("fornecedores");
  const { dados: produtos } = useColecao<Produto>("produtos");
  const { dados: lancamentos } = useColecao<Lancamento>("lancamentos");
  const { dados: movimentos } = useColecao<Movimento>("movimentos");
  const [form, setForm] = useState<FormC | null>(null);
  const [nBoletos, setNBoletos] = useState("5");
  const [listaForn, setListaForn] = useState(false);
  const [buscaForn, setBuscaForn] = useState("");
  const [forn, setForn] = useState<FormF | null>(null);
  async function salvarForn() {
    if (!forn) return;
    try {
      await gravar({ autor, escritas: [{ colecao: "fornecedores", registro: { ...forn, id: forn.id ?? novoId() } }] });
      setForn(null);
      toast.success("Fornecedor salvo");
    } catch (e) { toast.error(erroMsg(e)); }
  }
  async function excluirForn(f: Fornecedor) {
    if (dados.some((c) => c.fornecedorId === f.id && c.status === "Pedido")) return void toast.error("Este fornecedor tem pedido de compra em aberto.");
    if (!confirm(`Excluir o fornecedor ${f.nome}?`)) return;
    try {
      await gravar({ autor, remocoes: [{ colecao: "fornecedores", id: f.id, detalhe: `Fornecedor ${f.nome} excluído` }] });
      toast.success("Fornecedor excluído");
    } catch (e) { toast.error(erroMsg(e)); }
  }
  function pedirPorWhatsApp(c: Compra) {
    const f = fornecedores.find((x) => x.id === c.fornecedorId);
    const linhas = c.itens
      .map((i) => `• ${i.quantidade} ${produtos.find((p) => p.id === i.produtoId)?.unidade ?? "UN"} - ${i.descricao}`)
      .join("\n");
    const msg = `Olá${f?.contato ? ` ${f.contato}` : ""}! Aqui é da Adriano Auto Som.\n\nGostaria de solicitar/orçar os itens abaixo (pedido ${c.numero}):\n\n${linhas}\n\nPode me passar os valores e o prazo de entrega? Obrigado!`;
    const link = linkWhatsApp(f?.telefone, msg);
    if (!link) return void toast.error("Fornecedor sem telefone válido para WhatsApp.");
    window.open(link, "_blank", "noopener,noreferrer");
  }
  async function salvar() {
    if (!form) return;
    try {
      const itens = form.itens.map((i) => ({ produtoId: i.produtoId, descricao: produtos.find((p) => p.id === i.produtoId)?.nome ?? "", quantidade: Number(i.quantidade), custoUnitario: Number(i.custoUnitario) }));
      const total = centavos(itens.reduce((s, i) => s + i.quantidade * i.custoUnitario, 0));
      const usaBoletos = form.formaPagamento === "Boleto" && form.parcelas.length > 0;
      const parcelas = usaBoletos ? form.parcelas.map((p) => ({ id: novoId(), valor: Number(p.valor), vencimento: p.vencimento })) : [];
      if (usaBoletos) {
        if (parcelas.some((p) => !(p.valor > 0) || !p.vencimento)) return void toast.error("Preencha o valor e o vencimento de todos os boletos.");
        const soma = centavos(parcelas.reduce((s, p) => s + p.valor, 0));
        if (Math.abs(soma - total) > 0.009) return void toast.error(`A soma dos boletos (${brl(soma)}) é diferente do total do pedido (${brl(total)}).`);
      }
      const venc = usaBoletos ? (parcelas.map((p) => p.vencimento).sort()[0] ?? form.vencimento) : form.vencimento;
      const numero = await proximoNumero("compras", "C");
      await gravar({ autor, escritas: [{ colecao: "compras", registro: { id: novoId(), numero, fornecedorId: form.fornecedorId, fornecedorNome: fornecedores.find((f) => f.id === form.fornecedorId)?.nome ?? "", itens, total, status: "Pedido", dataPedido: hojeISO(), notaFiscal: form.notaFiscal, vencimento: venc, formaPagamento: form.formaPagamento, parcelas } }] });
      setForm(null); toast.success(`Pedido ${numero} criado`);
    } catch (e) { toast.error(erroMsg(e)); }
  }
  async function receber(c: Compra) {
    if (!confirm(`Receber ${c.numero}? O estoque será somado.`)) return;
    try {
      await gravar({
        autor,
        escritas: [
          { colecao: "compras", acao: "status", detalhe: `Compra ${c.numero} recebida`, registro: { ...c, status: "Recebida", dataRecebimento: hojeISO() } },
          ...lancamentosCompra(c),
        ],
        movimentos: c.itens.map((i) => ({ produtoId: i.produtoId, delta: i.quantidade, origem: "compra" as const, referenciaId: c.id, observacao: `Compra ${c.numero}` })),
      });
      toast.success("Mercadoria recebida e estoque atualizado");
    } catch (e) { toast.error(erroMsg(e)); }
  }

  async function desfazerRecebimento(c: Compra) {
    const lancamentosVinculados = lancamentos.filter((l) => l.origem === "compra" && l.referenciaId === c.id);
    const jaPagos = lancamentosVinculados.filter((l) => Boolean(l.pagoEm) || (l.valorPago ?? 0) > 0);
    if (jaPagos.length > 0) {
      return void toast.error(`Não é possível desfazer: há ${jaPagos.length} boleto(s)/conta(s) desta compra já marcado(s) como pago no Financeiro. Reabra o pagamento antes.`);
    }

    const movsAtivos = movimentos.filter((m) => m.origem === "compra" && m.referenciaId === c.id);
    const temMovimento = movsAtivos.length > 0;

    if (temMovimento) {
      for (const item of c.itens) {
        const prod = produtos.find((p) => p.id === item.produtoId);
        if (prod && prod.quantidade - item.quantidade < 0) {
          return void toast.error(`Não dá para desfazer: o saldo de "${prod.nome}" ficaria negativo (${Number((prod.quantidade - item.quantidade).toFixed(2))}).`);
        }
      }
    }

    const msg = temMovimento
      ? `Desfazer o recebimento da compra ${c.numero}?\n\nO status voltará para "Pedido", a entrada de estoque será estornada e as contas a pagar vinculadas serão canceladas.`
      : `Desfazer o recebimento da compra ${c.numero}?\n\nO movimento de estoque já foi excluído manualmente. O status voltará para "Pedido" e as contas a pagar vinculadas serão canceladas.`;

    if (!confirm(msg)) return;

    try {
      await gravar({
        autor,
        escritas: [
          {
            colecao: "compras",
            acao: "status",
            detalhe: `Recebimento da compra ${c.numero} desfeito`,
            registro: { ...c, status: "Pedido", dataRecebimento: "" },
          },
        ],
        remocoes: [
          ...lancamentosVinculados.map((l) => ({
            colecao: "lancamentos" as const,
            id: l.id,
            detalhe: `Lançamento da compra ${c.numero} cancelado por estorno de recebimento`,
          })),
        ],
        ...(temMovimento
          ? {
              movimentos: c.itens.map((i) => ({
                produtoId: i.produtoId,
                delta: -i.quantidade,
                origem: "estorno" as const,
                referenciaId: c.id,
                observacao: `Estorno de recebimento Compra ${c.numero}`,
              })),
            }
          : {}),
      });
      toast.success(`Recebimento da compra ${c.numero} desfeito com sucesso`);
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }

  async function excluirCompra(c: Compra) {
    if (!pode("excluir")) return;
    const lancamentosVinculados = lancamentos.filter((l) => l.origem === "compra" && l.referenciaId === c.id);
    const jaPagos = lancamentosVinculados.filter((l) => Boolean(l.pagoEm) || (l.valorPago ?? 0) > 0);
    if (jaPagos.length > 0) {
      return void toast.error(`Não é possível excluir: há ${jaPagos.length} boleto(s)/conta(s) desta compra já marcado(s) como pago no Financeiro. Reabra o pagamento antes.`);
    }

    const movsAtivos = movimentos.filter((m) => m.origem === "compra" && m.referenciaId === c.id);
    const temMovimento = movsAtivos.length > 0;

    if (temMovimento && c.status === "Recebida") {
      for (const item of c.itens) {
        const prod = produtos.find((p) => p.id === item.produtoId);
        if (prod && prod.quantidade - item.quantidade < 0) {
          return void toast.error(`Não dá para excluir: o saldo de "${prod.nome}" ficaria negativo (${Number((prod.quantidade - item.quantidade).toFixed(2))}).`);
        }
      }
    }

    const msg = c.status === "Recebida"
      ? (temMovimento
          ? `Excluir a compra ${c.numero} (${c.fornecedorNome}) definitivamente?\n\nO pedido será excluído, o estoque estornado e as contas a pagar canceladas.`
          : `Excluir a compra ${c.numero} (${c.fornecedorNome}) definitivamente?\n\nO pedido será excluído e as contas a pagar canceladas. (O estoque já havia sido estornado).`)
      : `Excluir o pedido de compra ${c.numero} (${c.fornecedorNome})?`;

    if (!confirm(msg)) return;

    try {
      await gravar({
        autor,
        remocoes: [
          { colecao: "compras", id: c.id, detalhe: `Compra ${c.numero} excluída` },
          ...lancamentosVinculados.map((l) => ({
            colecao: "lancamentos" as const,
            id: l.id,
            detalhe: `Lançamento da compra ${c.numero} excluído`,
          })),
        ],
        ...(temMovimento && c.status === "Recebida"
          ? {
              movimentos: c.itens.map((i) => ({
                produtoId: i.produtoId,
                delta: -i.quantidade,
                origem: "estorno" as const,
                referenciaId: c.id,
                observacao: `Exclusão de compra recebida ${c.numero}`,
              })),
            }
          : {}),
      });
      toast.success(`Compra ${c.numero} excluída`);
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }
  const setItem = (idx: number, k: keyof ItemF, v: string) => setForm((f) => f && { ...f, itens: f.itens.map((i, j) => {
    if (j !== idx) return i;
    const n = { ...i, [k]: v };
    if (k === "produtoId") n.custoUnitario = String(produtos.find((p) => p.id === v)?.custo ?? 0);
    return n;
  }) });
  const totalForm = form ? centavos(form.itens.reduce((s, i) => s + (Number(i.quantidade) || 0) * (Number(i.custoUnitario) || 0), 0)) : 0;
  const somaParcelas = form ? centavos(form.parcelas.reduce((s, p) => s + (Number(p.valor) || 0), 0)) : 0;
  const termoForn = buscaForn.trim().toLowerCase();
  const digitosForn = buscaForn.replace(/\D/g, "");
  const fornFiltrados = [...fornecedores]
    .filter((f) => {
      if (!termoForn) return true;
      const texto = `${f.nome} ${f.telefone ?? ""} ${f.contato ?? ""} ${f.categoria ?? ""} ${f.cnpj ?? ""}`.toLowerCase();
      return texto.includes(termoForn) || (digitosForn.length >= 3 && (f.telefone ?? "").replace(/\D/g, "").includes(digitosForn));
    })
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const categoriasForn = [...new Set(fornecedores.map((f) => f.categoria ?? "").filter(Boolean))];
  return (
    <div className="space-y-4">
      <PageHeader titulo="Compras" acoes={<>
        <Button variant="secondary" onClick={() => setListaForn(true)}><Users className="mr-1 h-4 w-4" />Fornecedores</Button>
        <Button variant="secondary" onClick={() => setForn({ ...FORN_VAZIO })}>Novo fornecedor</Button>
        <Button onClick={() => setForm({ fornecedorId: "", notaFiscal: "", vencimento: hojeISO(), formaPagamento: "Boleto", itens: [{ produtoId: "", quantidade: "1", custoUnitario: "0" }], parcelas: [] })}><Plus className="mr-1 h-4 w-4" />Novo pedido</Button>
      </>} />
      {dados.length === 0 ? <Vazio>Nenhuma compra registrada.</Vazio> : (
        <Tabela cab={["Nº", "Fornecedor", "Pedido", "Itens", "Total", "Status", ""]}>
          {[...dados].sort((a, b) => b.numero.localeCompare(a.numero)).map((c) => (
            <tr key={c.id}>
              <td className={TD}>{c.numero}</td><td className={TD}>{c.fornecedorNome}</td><td className={TD}>{dataBR(c.dataPedido + "T12:00")}</td>
              <td className={TD}>{c.itens.map((i) => `${i.quantidade}× ${i.descricao}`).join(", ")}</td>
              <td className={TD}>{brl(c.total)}</td><td className={TD}><StatusBadge status={c.status} /></td>
              <td className={`${TD} whitespace-nowrap text-right`}>
                <Button size="icon" variant="ghost" title="Enviar pedido por WhatsApp" onClick={() => pedirPorWhatsApp(c)}><MessageCircle className="h-4 w-4" /></Button>
                {c.status === "Pedido" && <Button size="sm" onClick={() => void receber(c)}><PackageCheck className="mr-1 h-4 w-4" />Receber</Button>}
                {c.status === "Recebida" && (
                  <Button size="icon" variant="ghost" title="Desfazer recebimento (voltar para Pedido)" onClick={() => void desfazerRecebimento(c)}>
                    <Undo2 className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                  </Button>
                )}
                {pode("excluir") && (
                  <Button size="icon" variant="ghost" title="Excluir compra" className="text-destructive hover:text-destructive" onClick={() => void excluirCompra(c)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Tabela>
      )}
      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Novo pedido de compra</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Fornecedor"><select className={SEL} value={form.fornecedorId} onChange={(e) => setForm({ ...form, fornecedorId: e.target.value })}><option value="">Selecione…</option>{fornecedores.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Campo>
                <Campo rotulo="Nota fiscal"><Input value={form.notaFiscal} onChange={(e) => setForm({ ...form, notaFiscal: e.target.value })} /></Campo>
                <Campo rotulo="Vencimento"><Input type="date" value={form.vencimento} onChange={(e) => setForm({ ...form, vencimento: e.target.value })} /></Campo>
                <Campo rotulo="Pagamento"><select className={SEL} value={form.formaPagamento} onChange={(e) => setForm({ ...form, formaPagamento: e.target.value })}>{formasPagamento.map((f) => <option key={f}>{f}</option>)}</select></Campo>
              </div>
              {form.itens.map((i, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_80px_110px_40px] gap-2">
                  <BuscaProduto produtos={produtos} valor={i.produtoId} onEscolher={(id) => setItem(idx, "produtoId", id)} />
                  <Input type="number" step="0.01" min="0" value={i.quantidade} onChange={(e) => setItem(idx, "quantidade", e.target.value)} />
                  <Input type="number" step="0.01" value={i.custoUnitario} onChange={(e) => setItem(idx, "custoUnitario", e.target.value)} />
                  <Button size="icon" variant="ghost" onClick={() => setForm({ ...form, itens: form.itens.filter((_, j) => j !== idx) })}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <Button variant="secondary" size="sm" onClick={() => setForm({ ...form, itens: [...form.itens, { produtoId: "", quantidade: "1", custoUnitario: "0" }] })}>+ Item</Button>
              <p className="text-right text-sm font-semibold">Total do pedido: {brl(totalForm)}</p>
              {form.formaPagamento === "Boleto" && (
                <div className="space-y-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <Campo rotulo="Nº de boletos" className="w-32"><Input type="number" min="1" max="24" value={nBoletos} onChange={(e) => setNBoletos(e.target.value)} /></Campo>
                    <Button type="button" variant="secondary" size="sm" onClick={() => setForm({ ...form, parcelas: dividir(totalForm, Number(nBoletos), form.vencimento) })}>Gerar boletos</Button>
                    {form.parcelas.length > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, parcelas: [] })}>Limpar (boleto único)</Button>}
                  </div>
                  <p className="text-xs text-muted-foreground">O 1º boleto usa o vencimento acima; os demais ficam de 30 em 30 dias e podem ser editados.</p>
                  {form.parcelas.map((p, idx) => (
                    <div key={idx} className="grid grid-cols-[28px_1fr_1fr_40px] items-center gap-2 text-sm">
                      <span className="text-muted-foreground">{idx + 1}</span>
                      <Input type="date" value={p.vencimento} onChange={(e) => setForm({ ...form, parcelas: form.parcelas.map((x, j) => (j === idx ? { ...x, vencimento: e.target.value } : x)) })} />
                      <Input type="number" step="0.01" value={p.valor} onChange={(e) => setForm({ ...form, parcelas: form.parcelas.map((x, j) => (j === idx ? { ...x, valor: e.target.value } : x)) })} />
                      <Button type="button" size="icon" variant="ghost" onClick={() => setForm({ ...form, parcelas: form.parcelas.filter((_, j) => j !== idx) })}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  ))}
                  {form.parcelas.length > 0 && (
                    <p className={`text-xs ${Math.abs(somaParcelas - totalForm) > 0.009 ? "text-destructive" : "text-muted-foreground"}`}>
                      Soma dos boletos: {brl(somaParcelas)} de {brl(totalForm)}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
          <DialogFooter><Button onClick={() => void salvar()}>Salvar pedido</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={listaForn} onOpenChange={setListaForn}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>Fornecedores</DialogTitle></DialogHeader>
          <Input className="max-w-sm" placeholder="Buscar por nome, telefone ou categoria" value={buscaForn} onChange={(e) => setBuscaForn(e.target.value)} />
          {fornFiltrados.length === 0 ? <Vazio>Nenhum fornecedor encontrado.</Vazio> : (
            <Tabela cab={["Nome", "Categoria", "Telefone", "Contato", ""]}>
              {fornFiltrados.map((f) => {
                const zap = linkWhatsApp(f.telefone, `Olá${f.contato ? ` ${f.contato}` : ""}! Aqui é da Adriano Auto Som.`);
                return (
                  <tr key={f.id}>
                    <td className={TD}>{f.nome}</td>
                    <td className={TD}>{f.categoria || "—"}</td>
                    <td className={TD}>{f.telefone || "—"}</td>
                    <td className={TD}>{f.contato || "—"}</td>
                    <td className={`${TD} whitespace-nowrap text-right`}>
                      {zap ? (
                        <Button asChild size="icon" variant="ghost" title="Abrir WhatsApp"><a href={zap} target="_blank" rel="noopener noreferrer"><MessageCircle className="h-4 w-4" /></a></Button>
                      ) : (
                        <Button size="icon" variant="ghost" disabled title="Sem telefone válido"><MessageCircle className="h-4 w-4" /></Button>
                      )}
                      <Button size="icon" variant="ghost" title="Editar" onClick={() => setForn({ ...f, cnpj: f.cnpj ?? "", telefone: f.telefone ?? "", contato: f.contato ?? "", categoria: f.categoria ?? "" } as FormF)}><Pencil className="h-4 w-4" /></Button>
                      {pode("excluir") && <Button size="icon" variant="ghost" title="Excluir" onClick={() => void excluirForn(f)}><Trash2 className="h-4 w-4" /></Button>}
                    </td>
                  </tr>
                );
              })}
            </Tabela>
          )}
          <DialogFooter><Button onClick={() => setForn({ ...FORN_VAZIO })}>Novo fornecedor</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!forn} onOpenChange={(v) => !v && setForn(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{forn?.id ? "Editar fornecedor" : "Novo fornecedor"}</DialogTitle></DialogHeader>
          {forn && (
            <div className="space-y-3">
              <Campo rotulo="Nome"><Input value={forn.nome} onChange={(e) => setForn({ ...forn, nome: e.target.value })} /></Campo>
              <Campo rotulo="Categoria">
                <Input list="categorias-fornecedor" value={forn.categoria} onChange={(e) => setForn({ ...forn, categoria: e.target.value })} placeholder="Ex: Som, Insulfilme, Cabos" />
                <datalist id="categorias-fornecedor">{categoriasForn.map((c) => <option key={c} value={c} />)}</datalist>
              </Campo>
              <Campo rotulo="CNPJ"><Input value={forn.cnpj} onChange={(e) => setForn({ ...forn, cnpj: e.target.value })} /></Campo>
              <Campo rotulo="Telefone"><Input value={forn.telefone} onChange={(e) => setForn({ ...forn, telefone: e.target.value })} /></Campo>
              <Campo rotulo="Contato"><Input value={forn.contato} onChange={(e) => setForn({ ...forn, contato: e.target.value })} /></Campo>
            </div>
          )}
          <DialogFooter><Button onClick={() => void salvarForn()}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
