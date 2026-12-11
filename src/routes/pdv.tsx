import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Minus, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Bipador } from "@/components/app/Bipador";
import { NotinhaBalcao } from "@/components/app/NotinhaBalcao";
import { CampoMoeda } from "@/components/app/CampoMoeda";
import { Campo, PageHeader, SEL, Tabela, TD, Vazio, erroMsg } from "@/components/app/kit";
import { gravar, novoId, proximoNumero, useColecao } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { brl, centavos, dataHoraBR, hojeISO } from "@/lib/calc";
import { diaLocal, diaParaISO } from "@/lib/datas";
import { formasPagamentoVenda, type Cliente, type FormaPagamentoVenda, type Lancamento, type Produto, type Venda } from "@/lib/schemas";

export const Route = createFileRoute("/pdv")({
  head: () => meta("PDV / Balcão", "Venda rápida no balcão com leitor de código de barras."),
  component: PDV,
});

type Item = { produtoId: string; descricao: string; codigoBarras: string; quantidade: number; valorUnitario: number; custoUnitario: number; garantia: string; max: number };
type Edicao = { venda: Venda; forma: FormaPagamentoVenda; dia: string; venc: string };

const GARANTIAS_PDV = ["Sem garantia", "3 meses", "6 meses", "1 ano", "3 anos", "5 anos", "Permanente"];

function PDV() {
  const { autor, usuario } = useAuth();
  const ehProprietaria = usuario?.perfil === "proprietaria";
  const { dados: produtos } = useColecao<Produto>("produtos");
  const { dados: vendas } = useColecao<Venda>("vendas");
  const { dados: clientes } = useColecao<Cliente>("clientes");
  const { dados: lancamentos } = useColecao<Lancamento>("lancamentos", ehProprietaria);
  const [itens, setItens] = useState<Item[]>([]);
  const [busca, setBusca] = useState("");
  const [desconto, setDesconto] = useState(0);
  const [forma, setForma] = useState<FormaPagamentoVenda>("PIX");
  const [recebido, setRecebido] = useState("");
  const [cliente, setCliente] = useState("");
  const [clienteId, setClienteId] = useState("");
  const [vencimento, setVencimento] = useState(hojeISO());
  const [dataVenda, setDataVenda] = useState(diaLocal());
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [impressao, setImpressao] = useState<{ venda: Venda; chave: number } | null>(null);

  useEffect(() => {
    if (!impressao) return;
    const limpar = () => setImpressao(null);
    window.addEventListener("afterprint", limpar, { once: true });
    const t = window.setTimeout(() => window.print(), 150);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", limpar);
    };
  }, [impressao]);

  const adicionar = useCallback((p: Produto) => {
    setItens((lista) => {
      const ex = lista.find((i) => i.produtoId === p.id);
      const qtd = (ex?.quantidade ?? 0) + 1;
      if (qtd > p.quantidade) { toast.error(`Sem estoque de ${p.nome} (disponível ${p.quantidade}).`); return lista; }
      if (ex) return lista.map((i) => (i === ex ? { ...i, quantidade: qtd } : i));
      return [...lista, { produtoId: p.id, descricao: p.nome, codigoBarras: p.codigoBarras, quantidade: 1, valorUnitario: p.precoVenda, custoUnitario: p.custo, garantia: "Sem garantia", max: p.quantidade }];
    });
  }, []);
  const onCodigo = useCallback((c: string) => {
    const p = produtos.find((x) => x.codigoBarras === c);
    if (p) adicionar(p); else toast.error(`Código ${c} não encontrado`);
  }, [produtos, adicionar]);

  const subtotal = centavos(itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0));
  const desc = Math.min(subtotal, Math.max(0, desconto || 0));
  const total = centavos(subtotal - desc);
  const aReceber = forma === "A receber";
  const rec = aReceber ? 0 : forma === "Dinheiro" ? Number(recebido) || 0 : total;
  const troco = Math.max(0, centavos(rec - total));

  const termoCliente = cliente.trim().toLowerCase();
  const digitosCliente = termoCliente.replace(/\D/g, "");
  const sugestoesCliente = !clienteId && termoCliente.length >= 2
    ? clientes
        .filter((c) => c.nome.toLowerCase().includes(termoCliente) || (digitosCliente.length >= 3 && (c.telefone ?? "").replace(/\D/g, "").includes(digitosCliente)))
        .slice(0, 6)
    : [];

  function imprimirNotinha(v: Venda) {
    setImpressao({ venda: v, chave: Date.now() });
  }

  async function finalizar() {
    if (aReceber && !clienteId) return void toast.error("Para vender a receber, selecione um cliente cadastrado.");
    if (!dataVenda) return void toast.error("Informe a data da venda.");
    if (dataVenda > diaLocal()) return void toast.error("A data da venda não pode ser no futuro.");
    setSalvando(true);
    try {
      const id = novoId();
      const numero = await proximoNumero("vendas", "V");
      const agora = diaParaISO(dataVenda);
      const venda: Venda = { id, numero, itens: itens.map(({ max: _m, ...i }) => i), subtotal, desconto: desc, total, formaPagamento: forma, valorRecebido: rec, troco, clienteId, clienteNome: cliente, data: agora };
      await gravar({
        autor,
        escritas: [
          { colecao: "vendas", acao: "venda", detalhe: `Venda ${numero} · ${brl(total)} · ${forma}`, registro: venda },
          forma === "A receber"
            ? { colecao: "lancamentos", acao: "criar", detalhe: `A receber venda ${numero} · ${brl(total)} · ${cliente}`, registro: { id: novoId(), tipo: "receber", descricao: `Venda balcão ${numero} · ${cliente}`, valor: total, vencimento, formaPagamento: "PIX", categoria: "Vendas balcão", origem: "pdv", referenciaId: id, clienteId } }
            : { colecao: "lancamentos", acao: "pagamento", detalhe: `Recebido venda ${numero} · ${brl(total)}`, registro: { id: novoId(), tipo: "receber", descricao: `Venda balcão ${numero}${cliente ? ` · ${cliente}` : ""}`, valor: total, vencimento: dataVenda, pagoEm: agora, formaPagamento: forma, categoria: "Vendas balcão", origem: "pdv", referenciaId: id, baixadoPor: autor.nome, clienteId } },
        ],
        movimentos: itens.map((i) => ({ produtoId: i.produtoId, delta: -Number(i.quantidade.toFixed(2)), origem: "pdv" as const, referenciaId: id, observacao: `Venda ${numero}` })),
      });
      toast.success(`Venda ${numero} concluída${troco ? ` · troco ${brl(troco)}` : ""}`, {
        duration: 10000,
        action: { label: "Imprimir notinha", onClick: () => imprimirNotinha(venda) },
      });
      setItens([]); setDesconto(0); setRecebido(""); setCliente(""); setClienteId(""); setVencimento(hojeISO()); setDataVenda(diaLocal());
    } catch (e) { toast.error(erroMsg(e)); } finally { setSalvando(false); }
  }

  async function excluirVenda(v: Venda) {
    if (!ehProprietaria) return;
    const vinculados = lancamentos.filter((l) => l.origem === "pdv" && l.referenciaId === v.id);
    const existentes = v.itens.filter((i) => produtos.some((p) => p.id === i.produtoId));
    if (!confirm(`Excluir a venda ${v.numero}?\n\nOs itens voltam para o estoque e o lançamento financeiro vinculado (${vinculados.length}) será removido.`)) return;
    try {
      await gravar({
        autor,
        remocoes: [
          { colecao: "vendas" as const, id: v.id, detalhe: `Venda ${v.numero} excluída` },
          ...vinculados.map((l) => ({ colecao: "lancamentos" as const, id: l.id, detalhe: `Lançamento da venda ${v.numero} excluído` })),
        ],
        movimentos: existentes.map((i) => ({ produtoId: i.produtoId, delta: Number(i.quantidade.toFixed(2)), origem: "estorno" as const, referenciaId: v.id, observacao: `Exclusão da venda ${v.numero}` })),
      });
      toast.success(`Venda ${v.numero} excluída e estoque devolvido`);
    } catch (e) { toast.error(erroMsg(e)); }
  }

  function abrirEdicao(v: Venda) {
    const l = lancamentos.find((x) => x.origem === "pdv" && x.referenciaId === v.id);
    setEdicao({ venda: v, forma: v.formaPagamento, dia: diaLocal(v.data), venc: l?.vencimento || hojeISO() });
  }

  async function salvarEdicao() {
    if (!edicao || !ehProprietaria) return;
    const { venda: v, forma: f, dia, venc } = edicao;
    if (!dia) return void toast.error("Informe a data da venda.");
    if (dia > diaLocal()) return void toast.error("A data da venda não pode ser no futuro.");
    if (f === "A receber" && !v.clienteId) return void toast.error("Venda a receber exige cliente cadastrado, e esta venda não tem cliente vinculado.");
    if (f === "A receber" && !venc) return void toast.error("Informe o vencimento.");
    const vinculado = lancamentos.find((l) => l.origem === "pdv" && l.referenciaId === v.id);
    const temRecebimentos = !!vinculado && v.formaPagamento === "A receber" && ((vinculado.pagamentos?.length ?? 0) > 0 || (vinculado.valorPago ?? 0) > 0);
    if (temRecebimentos && f !== v.formaPagamento) {
      return void toast.error("Esta venda já tem recebimentos registrados no Financeiro. Estorne-os lá antes de trocar a forma de pagamento.");
    }
    const dataISO = diaParaISO(dia, v.data);
    const valorRecebido = f === "Dinheiro" ? (v.formaPagamento === "Dinheiro" ? v.valorRecebido : v.total) : f === "A receber" ? 0 : v.total;
    const nova: Venda = { ...v, formaPagamento: f, data: dataISO, valorRecebido, troco: f === "Dinheiro" ? Math.max(0, centavos(valorRecebido - v.total)) : 0 };
    const base = vinculado ?? {
      id: novoId(),
      tipo: "receber" as const,
      descricao: `Venda balcão ${v.numero}${v.clienteNome ? ` · ${v.clienteNome}` : ""}`,
      categoria: "Vendas balcão",
      origem: "pdv" as const,
      referenciaId: v.id,
      clienteId: v.clienteId,
    };
    const lanc = temRecebimentos
      ? { ...base, vencimento: venc }
      : f === "A receber"
        ? { ...base, valor: v.total, vencimento: venc, pagoEm: "", valorPago: 0, pagamentos: [], dataUltimoPagamento: "", baixadoPor: "", formaPagamento: "PIX" as const }
        : { ...base, valor: v.total, vencimento: dia, pagoEm: dataISO, valorPago: v.total, pagamentos: [], dataUltimoPagamento: "", baixadoPor: vinculado?.baixadoPor || autor.nome, formaPagamento: f };
    setSalvando(true);
    try {
      await gravar({
        autor,
        escritas: [
          { colecao: "vendas", acao: "alterar", detalhe: `Venda ${v.numero} editada · ${v.formaPagamento} → ${f} · ${dataHoraBR(v.data)} → ${dataHoraBR(dataISO)}`, registro: nova },
          { colecao: "lancamentos", acao: vinculado ? "alterar" : "criar", detalhe: `Lançamento da venda ${v.numero} sincronizado`, registro: lanc },
        ],
      });
      toast.success(`Venda ${v.numero} atualizada`);
      setEdicao(null);
    } catch (e) { toast.error(erroMsg(e)); } finally { setSalvando(false); }
  }

  const sugestoes = busca.length >= 2 ? produtos.filter((p) => p.nome.toLowerCase().includes(busca.toLowerCase())).slice(0, 6) : [];
  const hoje = vendas.filter((v) => v.data.slice(0, 10) === hojeISO());
  return (
    <>
    <div className="space-y-4 print:hidden">
      <PageHeader titulo="PDV / Balcão" descricao={`Hoje: ${hoje.length} vendas · ${brl(hoje.reduce((s, v) => s + v.total, 0))}`} />
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          <Bipador onCodigo={onCodigo} />
          <div className="relative">
            <Input placeholder="Ou busque pelo nome do produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
            {sugestoes.length > 0 && (
              <div className="absolute z-10 mt-1 w-full rounded-md border bg-popover shadow">
                {sugestoes.map((p) => (
                  <button key={p.id} className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => { adicionar(p); setBusca(""); }}>
                    <span>{p.nome}</span><span className="text-muted-foreground">{brl(p.precoVenda)} · {p.quantidade} un</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {itens.length === 0 ? <Vazio>Bipe um produto para começar a venda.</Vazio> : (
            <Tabela cab={["Produto", "Garantia", "Qtd", "Unit.", "Total", ""]}>
              {itens.map((i, idx) => (
                <tr key={i.produtoId}>
                  <td className={TD}>{i.descricao}</td>
                  <td className={TD}>
                    <select className={`${SEL} w-36`} value={i.garantia} onChange={(e) => setItens(itens.map((x, j) => (j === idx ? { ...x, garantia: e.target.value } : x)))}>
                      {GARANTIAS_PDV.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </td>
                  <td className={TD}>
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setItens(itens.map((x, j) => j === idx ? { ...x, quantidade: Math.max(0.01, Number((x.quantidade - 1).toFixed(2))) } : x))}><Minus className="h-3 w-3" /></Button>
                      <Input
                        type="number"
                        step="0.01"
                        min="0.01"
                        className="h-7 w-16 px-1 text-center text-xs"
                        value={i.quantidade}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (val > i.max) {
                            toast.error(`Estoque máximo disponível: ${i.max}`);
                            return;
                          }
                          setItens(itens.map((x, j) => (j === idx ? { ...x, quantidade: val } : x)));
                        }}
                      />
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => (Number((i.quantidade + 1).toFixed(2)) <= i.max ? setItens(itens.map((x, j) => j === idx ? { ...x, quantidade: Number((x.quantidade + 1).toFixed(2)) } : x)) : toast.error("Sem estoque suficiente"))}><Plus className="h-3 w-3" /></Button>
                    </div>
                  </td>
                  <td className={TD}>{brl(i.valorUnitario)}</td>
                  <td className={TD}>{brl(i.quantidade * i.valorUnitario)}</td>
                  <td className={TD}><Button size="icon" variant="ghost" onClick={() => setItens(itens.filter((_, j) => j !== idx))}><Trash2 className="h-4 w-4" /></Button></td>
                </tr>
              ))}
            </Tabela>
          )}
        </div>
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <Campo rotulo={aReceber ? "Cliente (obrigatório para venda a receber)" : "Cliente (opcional)"}>
            <div className="relative">
              <Input
                placeholder="Buscar cliente cadastrado ou digitar um nome"
                value={cliente}
                onChange={(e) => { setCliente(e.target.value); setClienteId(""); }}
              />
              {clienteId && (
                <p className="mt-1 flex items-center justify-between text-xs text-success">
                  <span>Cliente cadastrado vinculado</span>
                  <button type="button" className="underline" onClick={() => { setCliente(""); setClienteId(""); }}>trocar</button>
                </p>
              )}
              {sugestoesCliente.length > 0 && (
                <div className="absolute z-10 mt-1 w-full rounded-md border bg-popover shadow">
                  {sugestoesCliente.map((c) => (
                    <button key={c.id} type="button" className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => { setCliente(c.nome); setClienteId(c.id); }}>
                      <span>{c.nome}</span><span className="text-muted-foreground">{c.telefone}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Campo>
          <Campo rotulo="Data da venda">
            <div>
              <Input type="date" max={diaLocal()} value={dataVenda} onChange={(e) => setDataVenda(e.target.value)} />
              {dataVenda && dataVenda !== diaLocal() && (
                <p className="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400">Atenção: venda com data retroativa.</p>
              )}
            </div>
          </Campo>
          <Campo rotulo="Desconto (R$)"><CampoMoeda valor={desconto} onValor={setDesconto} /></Campo>
          <Campo rotulo="Forma de pagamento"><select className={SEL} value={forma} onChange={(e) => setForma(e.target.value as FormaPagamentoVenda)}>{formasPagamentoVenda.map((f) => <option key={f}>{f}</option>)}</select></Campo>
          {aReceber && <Campo rotulo="Vencimento"><Input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} /></Campo>}
          {forma === "Dinheiro" && <Campo rotulo="Valor recebido"><Input type="number" value={recebido} onChange={(e) => setRecebido(e.target.value)} /></Campo>}
          <div className="space-y-1 border-t pt-3 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{brl(subtotal)}</span></div>
            <div className="flex justify-between"><span>Desconto</span><span>− {brl(desc)}</span></div>
            <div className="flex justify-between font-display text-2xl font-bold"><span>Total</span><span>{brl(total)}</span></div>
            {forma === "Dinheiro" && <div className="flex justify-between text-success"><span>Troco</span><span>{brl(troco)}</span></div>}
          </div>
          <Button className="w-full" size="lg" disabled={!itens.length || salvando || (aReceber && !clienteId)} onClick={() => void finalizar()}>Finalizar venda</Button>
        </div>
      </div>
      <div>
        <h2 className="mb-2 font-display text-lg font-bold">Vendas recentes</h2>
        <Tabela cab={["Nº", "Data", "Itens", "Pagamento", "Total", "Vendedor", ""]}>
          {[...vendas].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 15).map((v) => (
            <tr key={v.id}>
              <td className={TD}>{v.numero}</td>
              <td className={TD}>{dataHoraBR(v.data)}</td>
              <td className={TD}>{v.itens.length}</td>
              <td className={TD}>{v.formaPagamento}</td>
              <td className={TD}>{brl(v.total)}</td>
              <td className={TD}>{v.criadoPorNome}</td>
              <td className={`${TD} whitespace-nowrap text-right`}>
                <Button size="icon" variant="ghost" title="Imprimir notinha" onClick={() => imprimirNotinha(v)}><Printer className="h-4 w-4" /></Button>
                {ehProprietaria && (
                  <>
                    <Button size="icon" variant="ghost" title="Editar venda (data e pagamento)" onClick={() => abrirEdicao(v)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" title="Excluir venda" className="text-destructive hover:text-destructive" onClick={() => void excluirVenda(v)}><Trash2 className="h-4 w-4" /></Button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </Tabela>
      </div>
    </div>
    <Dialog open={!!edicao} onOpenChange={(aberto) => !aberto && setEdicao(null)}>
      <DialogContent className="max-w-md print:hidden">
        <DialogHeader><DialogTitle>Editar venda {edicao?.venda.numero}</DialogTitle></DialogHeader>
        {edicao && (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">
              Total {brl(edicao.venda.total)}{edicao.venda.clienteNome ? ` · ${edicao.venda.clienteNome}` : ""}
            </p>
            <Campo rotulo="Data da venda">
              <Input type="date" max={diaLocal()} value={edicao.dia} onChange={(e) => setEdicao({ ...edicao, dia: e.target.value })} />
            </Campo>
            <Campo rotulo="Forma de pagamento">
              <select className={SEL} value={edicao.forma} onChange={(e) => setEdicao({ ...edicao, forma: e.target.value as FormaPagamentoVenda })}>
                {formasPagamentoVenda.map((f) => <option key={f}>{f}</option>)}
              </select>
            </Campo>
            {edicao.forma === "A receber" && (
              <Campo rotulo="Vencimento">
                <Input type="date" value={edicao.venc} onChange={(e) => setEdicao({ ...edicao, venc: e.target.value })} />
              </Campo>
            )}
            <p className="text-xs text-muted-foreground">
              O lançamento no Financeiro é atualizado junto. Itens e valores não mudam aqui; para isso, exclua e refaça a venda.
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={() => setEdicao(null)}>Cancelar</Button>
          <Button disabled={salvando} onClick={() => void salvarEdicao()}>Salvar alterações</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <NotinhaBalcao venda={impressao?.venda ?? null} />
    </>
  );
}
