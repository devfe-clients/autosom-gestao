import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Pencil, Plus, Printer, ScanBarcode, SlidersHorizontal, Tag, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Campo, PageHeader, SEL, Stat, Tabela, TD, Vazio, erroMsg } from "@/components/app/kit";
import { ScannerCamera } from "@/components/app/ScannerCamera";
import { gravar, novoId, useColecao } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { brl, dataHoraBR } from "@/lib/calc";
import { gerarEANInterno } from "@/lib/codigo-barras";
import {
  filtrarMovimentos,
  imprimirEtiqueta,
  imprimirInventario,
  imprimirMovimentos,
  intervaloPeriodo,
  origemMovimento,
  type PeriodoId,
} from "@/lib/imprimir";
import { categoriasProduto, type Fornecedor, type Movimento, type Produto } from "@/lib/schemas";

export const Route = createFileRoute("/estoque")({
  head: () => meta("Estoque", "Produtos, saldos e movimentações de estoque."),
  component: Estoque,
});

const VAZIO = { nome: "", codigoBarras: "", sku: "", categoria: "Outros", marca: "", unidade: "UN", custo: "", precoVenda: "", quantidade: "", estoqueMinimo: "", localizacao: "", fornecedorId: "", fornecedorNome: "" };
type Form = typeof VAZIO & { id?: string; criadoEm?: string };

const UNIDADES = [
  { valor: "UN", rotulo: "UN — Unidade" },
  { valor: "M", rotulo: "M — Metro" },
  { valor: "PAR", rotulo: "PAR — Par" },
  { valor: "KIT", rotulo: "KIT — Kit" },
  { valor: "CX", rotulo: "CX — Caixa" },
];

const PERIODOS: { id: PeriodoId; rotulo: string }[] = [
  { id: "hoje", rotulo: "Hoje" },
  { id: "7dias", rotulo: "Últimos 7 dias" },
  { id: "mes", rotulo: "Mês atual" },
  { id: "intervalo", rotulo: "Período (de / até)" },
];

/** Campo de moeda estilo Excel: digita 10 e já vale R$ 10,00. Centavos apenas se digitar vírgula ou ponto. */
function MoedaInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const formatarVisual = (val: string) => {
    const n = Number(String(val).replace(",", "."));
    if (!isNaN(n) && n > 0) {
      return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return "";
  };

  const [texto, setTexto] = useState(() => formatarVisual(value));

  useEffect(() => {
    setTexto(formatarVisual(value));
  }, [value]);

  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">R$</span>
      <Input
        inputMode="decimal"
        placeholder="0,00"
        className="pl-10 font-semibold"
        value={texto}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          let t = e.target.value.replace(/[^0-9.,]/g, "").replace(".", ",");
          const partes = t.split(",");
          if (partes.length > 2) {
            t = `${partes[0]},${partes.slice(1).join("")}`;
          }
          setTexto(t);
          const limpo = t.replace(",", ".");
          const num = Number(limpo);
          if (!isNaN(num) && num <= 1_000_000) {
            onChange(limpo);
          } else if (t === "") {
            onChange("0");
          }
        }}
        onBlur={() => {
          const num = Number(texto.replace(",", "."));
          if (!isNaN(num) && num > 0) {
            setTexto(num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
            onChange(num.toFixed(2));
          } else {
            setTexto("");
            onChange("0");
          }
        }}
      />
    </div>
  );
}

function Estoque() {
  const { autor, pode, usuario } = useAuth();
  const ehProprietaria = usuario?.perfil === "proprietaria";
  const colunaAcoes = pode("ajustar-estoque") || ehProprietaria;
  const { dados } = useColecao<Produto>("produtos");
  const { dados: movs } = useColecao<Movimento>("movimentos");
  const { dados: fornecedores } = useColecao<Fornecedor>("fornecedores");
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [bipar, setBipar] = useState<{ leitura: string; camera: boolean } | null>(null);
  const [impMov, setImpMov] = useState<{ periodo: PeriodoId; de: string; ate: string } | null>(null);
  const fornecedoresOrdenados = [...fornecedores].sort((a, b) => a.nome.localeCompare(b.nome));
  const [ajuste, setAjuste] = useState<{ p: Produto; delta: string; obs: string } | null>(null);
  const verCusto = pode("ver-custo");
  const categorias = [...new Set<string>([...categoriasProduto, ...dados.map((p) => p.categoria).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  const lista = dados
    .filter((p) => !categoria || p.categoria === categoria)
    .filter((p) => `${p.nome} ${p.codigoBarras} ${p.marca ?? ""}`.toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const totais = lista.reduce(
    (t, p) => ({ un: t.un + p.quantidade, custo: t.custo + p.quantidade * p.custo, venda: t.venda + p.quantidade * p.precoVenda }),
    { un: 0, custo: 0, venda: 0 },
  );
  async function salvar() {
    if (!form) return;
    const atual = dados.find((p) => p.id === form.id);
    if (form.codigoBarras && dados.some((p) => p.codigoBarras === form.codigoBarras && p.id !== form.id)) return void toast.error("Código de barras já usado em outro produto.");
    try {
      await gravar({
        autor,
        escritas: [{
          colecao: "produtos",
          registro: {
            ...atual,
            ...form,
            id: form.id ?? novoId(),
            custo: form.custo === "" ? 0 : Number(String(form.custo).replace(",", ".")) || 0,
            precoVenda: form.precoVenda === "" ? 0 : Number(String(form.precoVenda).replace(",", ".")) || 0,
            quantidade: atual
              ? atual.quantidade
              : form.quantidade === ""
              ? 0
              : Number(String(form.quantidade).replace(",", ".")) || 0,
            estoqueMinimo:
              form.estoqueMinimo === ""
                ? 1
                : Number(String(form.estoqueMinimo).replace(",", ".")) || 1,
            ativo: true,
          },
        }],
      });
      toast.success("Produto salvo");
      setForm(null);
    } catch (e) { toast.error(erroMsg(e)); }
  }

  async function ajustar() {
    if (!ajuste) return;
    try {
      await gravar({ autor, movimentos: [{ produtoId: ajuste.p.id, delta: Number(ajuste.delta), origem: "ajuste", observacao: ajuste.obs || "Ajuste manual" }] });
      toast.success("Estoque ajustado");
      setAjuste(null);
    } catch (e) { toast.error(erroMsg(e)); }
  }
  async function excluir(p: Produto | { id?: string; nome: string }) {
    if (!p.id) return;
    if (!confirm(`Tem certeza que deseja excluir o produto "${p.nome}" do estoque?`)) return;
    try {
      await gravar({
        autor,
        remocoes: [{ colecao: "produtos", id: p.id, detalhe: `Produto ${p.nome} excluído do estoque` }],
      });
      toast.success("Produto excluído com sucesso");
      if (form?.id === p.id) setForm(null);
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }
  function aplicarCodigo(bruto: string) {
    const codigo = bruto.trim();
    if (!codigo || !form) return;
    const outro = dados.find((p) => p.codigoBarras === codigo && p.id !== form.id);
    if (outro) toast.warning(`Este código já pertence a "${outro.nome}".`);
    setForm({ ...form, codigoBarras: codigo });
    setBipar(null);
  }
  const aplicarRef = useRef(aplicarCodigo);
  useEffect(() => {
    aplicarRef.current = aplicarCodigo;
  });
  const onCodigoCamera = useCallback((c: string) => aplicarRef.current(c), []);
  function etiquetaRapida(p: Produto) {
    if (!p.codigoBarras) return void toast.error("Cadastre um código de barras neste produto antes de imprimir a etiqueta.");
    imprimirEtiqueta(p);
  }
  const estornados = new Set(movs.filter((x) => x.origem === "estorno" && x.referenciaId).map((x) => x.referenciaId));
  async function estornar(m: Movimento) {
    const prod = dados.find((p) => p.id === m.produtoId);
    if (!prod) return void toast.error("Produto não encontrado para estornar.");
    const delta = -m.delta;
    const saldoEstorno = Number((prod.quantidade + delta).toFixed(2));
    if (saldoEstorno < 0) return void toast.error(`Não dá para estornar: o saldo atual (${prod.quantidade}) ficaria negativo.`);
    const sinal = delta > 0 ? "+" : "";
    if (!confirm(`Estornar a movimentação de "${m.produtoNome}"?\n\nSerá lançado um ajuste de ${sinal}${delta} (saldo ${prod.quantidade} → ${saldoEstorno}). O registro original continua no histórico.`)) return;
    try {
      await gravar({
        autor,
        movimentos: [{
          produtoId: m.produtoId,
          delta,
          origem: "estorno",
          referenciaId: m.id,
          observacao: `Estorno de ${m.origem} de ${dataHoraBR(m.criadoEm)} (${m.delta > 0 ? "+" : ""}${m.delta})`,
        }],
      });
      toast.success("Movimentação estornada");
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }
  async function excluirMovimento(m: Movimento) {
    if (!ehProprietaria) return;
    const prod = dados.find((p) => p.id === m.produtoId);
    const novoSaldo = prod ? Number((prod.quantidade - m.delta).toFixed(2)) : 0;
    if (prod && novoSaldo < 0) return void toast.error(`Não dá para excluir: o saldo de "${prod.nome}" ficaria negativo (${novoSaldo}).`);
    const sinal = m.delta > 0 ? "+" : "";
    const efeito = prod
      ? `O saldo de "${prod.nome}" vai de ${prod.quantidade} para ${novoSaldo}.`
      : "O produto não existe mais; só a movimentação será removida.";
    if (!confirm(`Excluir DEFINITIVAMENTE a movimentação (${sinal}${m.delta})?\n\n${efeito}\nEla some do histórico e não pode ser recuperada.`)) return;
    try {
      await gravar({
        autor,
        ...(prod
          ? { escritas: [{ colecao: "produtos" as const, registro: { ...prod, quantidade: novoSaldo }, detalhe: `Saldo ajustado por exclusão de movimentação (${sinal}${m.delta})` }] }
          : {}),
        remocoes: [{ colecao: "movimentos" as const, id: m.id, detalhe: `Movimentação de ${m.produtoNome} excluída (${m.origem})` }],
      });
      toast.success("Movimentação excluída e saldo ajustado");
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }
  function imprimirMov() {
    if (!impMov) return;
    const intervalo = intervaloPeriodo(impMov.periodo, impMov.de, impMov.ate);
    if (!intervalo) return void toast.error("Informe um período válido (data inicial até a final).");
    const filtradas = filtrarMovimentos(movs, intervalo.inicio, intervalo.fim);
    if (!filtradas.length) return void toast.info("Nenhuma movimentação nesse período.");
    imprimirMovimentos(filtradas, intervalo.rotulo);
    setImpMov(null);
  }
  function imprimirEstoque() {
    if (!dados.length) return void toast.info("Não há produtos no estoque para imprimir.");
    imprimirInventario(dados, verCusto);
  }
  const set = (k: keyof typeof VAZIO) => (e: { target: { value: string } }) => setForm((f) => f && { ...f, [k]: e.target.value });
  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Estoque"
        descricao={`${lista.length} de ${dados.length} produtos${busca || categoria ? " (filtrado)" : ""}`}
        acoes={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={imprimirEstoque}><Printer className="mr-1 h-4 w-4" />Imprimir estoque</Button>
            <Button onClick={() => setForm({ ...VAZIO })}><Plus className="mr-1 h-4 w-4" />Novo produto</Button>
          </div>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat rotulo="Unidades em estoque" valor={String(Number(totais.un.toFixed(2)))} detalhe={`${lista.length} produtos`} />
        {verCusto && <Stat rotulo="Valor a custo" valor={brl(totais.custo)} />}
        <Stat rotulo="Valor a preço de venda" valor={brl(totais.venda)} />
        {verCusto && (
          <Stat
            rotulo="Lucro projetado"
            tom="ok"
            valor={brl(totais.venda - totais.custo)}
            detalhe={totais.venda > 0 ? `${(((totais.venda - totais.custo) / totais.venda) * 100).toFixed(1)}% de margem` : undefined}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-sm" placeholder="Buscar por nome, código ou marca" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className={`${SEL} w-full sm:w-64`} value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Filtrar por categoria">
          <option value="">Todas as categorias</option>
          {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      {lista.length === 0 ? <Vazio>Nenhum produto.</Vazio> : (
        <Tabela cab={["Produto", "Código", "Categoria", ...(verCusto ? ["Custo"] : []), "Venda", "Saldo", "Total em estoque", ""]}>
          {lista.map((p) => (
            <tr key={p.id}>
              <td className={TD}>{p.nome}<div className="text-xs text-muted-foreground">{p.marca}</div></td>
              <td className={`${TD} font-mono text-xs`}>{p.codigoBarras || "—"}</td>
              <td className={TD}>{p.categoria}</td>
              {pode("ver-custo") && <td className={TD}>{brl(p.custo)}</td>}
              <td className={TD}>{brl(p.precoVenda)}</td>
              <td className={`${TD} font-bold ${p.quantidade <= p.estoqueMinimo ? "text-warning" : ""}`}>{p.quantidade} {p.unidade}</td>
              <td className={TD}>
                <div className="font-semibold">{brl(p.quantidade * p.precoVenda)}</div>
                {verCusto && (
                  <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                    <span>custo {brl(p.quantidade * p.custo)}</span>
                    {(() => {
                      const margemPct = p.custo > 0 ? ((p.precoVenda - p.custo) / p.custo) * 100 : 0;
                      const q =
                        margemPct >= 60
                          ? { label: "▲ Boa", cor: "text-emerald-500" }
                          : margemPct >= 30
                          ? { label: "▶ Razoável", cor: "text-amber-500" }
                          : { label: "▼ Baixa", cor: "text-rose-500" };
                      return (
                        <span className={`font-medium ${q.cor}`}>
                          ({margemPct.toFixed(0)}% {q.label})
                        </span>
                      );
                    })()}
                  </div>
                )}
              </td>
              <td className={`${TD} whitespace-nowrap text-right`}>
                <Button size="icon" variant="ghost" title="Imprimir etiqueta" onClick={() => etiquetaRapida(p)}><Tag className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" title="Editar produto" onClick={() => setForm({ ...VAZIO, ...p, sku: p.sku ?? "", marca: p.marca ?? "", localizacao: p.localizacao ?? "", fornecedorId: p.fornecedorId ?? "", fornecedorNome: p.fornecedorNome ?? "", custo: String(p.custo), precoVenda: String(p.precoVenda), quantidade: String(p.quantidade), estoqueMinimo: String(p.estoqueMinimo) } as Form)}><Pencil className="h-4 w-4" /></Button>
                {pode("ajustar-estoque") && <Button size="icon" variant="ghost" title="Ajustar saldo" onClick={() => setAjuste({ p, delta: "", obs: "" })}><SlidersHorizontal className="h-4 w-4" /></Button>}
                {pode("excluir") && (
                  <Button size="icon" variant="ghost" title="Excluir produto" className="text-destructive hover:text-destructive" onClick={() => void excluir(p)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </Tabela>
      )}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Últimas movimentações</h2>
          <Button size="sm" variant="outline" onClick={() => setImpMov({ periodo: "hoje", de: "", ate: "" })}>
            <Printer className="mr-1.5 h-4 w-4" />Imprimir movimentações
          </Button>
        </div>
        <Tabela cab={["Data", "Produto", "Tipo", "Qtd", "Saldo", "Origem / Motivo", "Por", ...(colunaAcoes ? [""] : [])]}>
          {[...movs].sort((a, b) => b.criadoEm!.localeCompare(a.criadoEm!)).slice(0, 30).map((m) => {
            const origem = origemMovimento(m);
            return (
              <tr key={m.id}>
                <td className={TD}>{dataHoraBR(m.criadoEm)}</td>
                <td className={TD}>{m.produtoNome}</td>
                <td className={`${TD} ${m.tipo === "entrada" ? "text-success" : "text-destructive"}`}>{m.tipo}</td>
                <td className={TD}>{m.delta > 0 ? "+" : ""}{m.delta}</td>
                <td className={TD}>{m.saldoAnterior} → {m.saldoApos}</td>
                <td className={TD}>
                  {origem.titulo}
                  {origem.detalhe && <div className="text-xs text-muted-foreground">{origem.detalhe}</div>}
                  {estornados.has(m.id) && <div className="text-xs font-medium text-warning">Estornado</div>}
                </td>
                <td className={TD}>{m.criadoPorNome}</td>
                {colunaAcoes && (
                  <td className={`${TD} whitespace-nowrap text-right`}>
                    {pode("ajustar-estoque") && (m.origem === "ajuste" || m.origem === "bipagem") && !estornados.has(m.id) && (
                      <Button size="icon" variant="ghost" title="Estornar movimentação" onClick={() => void estornar(m)}>
                        <Undo2 className="h-4 w-4" />
                      </Button>
                    )}
                    {ehProprietaria && (
                      <Button size="icon" variant="ghost" title="Excluir movimentação definitivamente" className="text-destructive hover:text-destructive" onClick={() => void excluirMovimento(m)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </Tabela>
      </div>
      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent
          className="max-h-[90vh] max-w-xl overflow-y-auto"
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <DialogHeader><DialogTitle>{form?.id ? "Editar produto" : "Novo produto"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Nome" className="sm:col-span-2"><Input value={form.nome} onChange={set("nome")} /></Campo>
              <Campo rotulo="Código de barras" className="sm:col-span-2">
                <div className="flex gap-2">
                  <Input value={form.codigoBarras} onChange={set("codigoBarras")} className="font-mono" />
                  <Button type="button" variant="secondary" onClick={() => setBipar({ leitura: "", camera: false })}><ScanBarcode className="mr-1 h-4 w-4" />Bipar</Button>
                  <Button type="button" variant="secondary" onClick={() => setForm({ ...form, codigoBarras: gerarEANInterno(dados.map((p) => p.codigoBarras)) })}>Gerar</Button>
                </div>
              </Campo>
              <Campo rotulo="Marca"><Input value={form.marca} onChange={set("marca")} /></Campo>
              <Campo rotulo="Categoria">
  <select className={SEL} value={form.categoria} onChange={set("categoria")}>
    {form.categoria && !(categoriasProduto as readonly string[]).includes(form.categoria) && <option value={form.categoria}>{form.categoria} (antiga)</option>}
    {categoriasProduto.map((c) => <option key={c}>{c}</option>)}
  </select>
</Campo>
              <Campo rotulo="Unidade de medida"><select className={SEL} value={form.unidade} onChange={set("unidade")}>{UNIDADES.map((u) => <option key={u.valor} value={u.valor}>{u.rotulo}</option>)}</select></Campo>
              <Campo rotulo="Fornecedor">
                <select
                  className={SEL}
                  value={form.fornecedorId}
                  onChange={(e) => {
                    const f = fornecedores.find((x) => x.id === e.target.value);
                    setForm({ ...form, fornecedorId: e.target.value, fornecedorNome: f?.nome ?? "" });
                  }}
                >
                  <option value="">Sem fornecedor</option>
                  {form.fornecedorId && !fornecedores.some((f) => f.id === form.fornecedorId) && (
                    <option value={form.fornecedorId}>{form.fornecedorNome || "Fornecedor removido"}</option>
                  )}
                  {fornecedoresOrdenados.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
                </select>
              </Campo>
              <Campo rotulo="Custo"><MoedaInput value={form.custo} onChange={(v) => setForm({ ...form, custo: v })} /></Campo>
              <Campo rotulo="Preço de venda"><MoedaInput value={form.precoVenda} onChange={(v) => setForm({ ...form, precoVenda: v })} /></Campo>
              {(() => {
                const custo = Number(form.custo) || 0;
                const venda = Number(form.precoVenda) || 0;
                if (custo <= 0 && venda <= 0) return null;
                const margemPct = custo > 0 ? ((venda - custo) / custo) * 100 : 0;
                const qualidade =
                  margemPct >= 60
                    ? { label: "▲ Boa", cor: "text-emerald-500" }
                    : margemPct >= 30
                    ? { label: "▶ Razoável", cor: "text-amber-500" }
                    : { label: "▼ Baixa", cor: "text-rose-500" };
                return (
                  <div className="sm:col-span-2 rounded-md bg-muted px-3 py-2 text-sm flex items-center justify-between border border-border">
                    <span className="text-muted-foreground">Margem sobre custo</span>
                    <span className={`font-semibold ${qualidade.cor}`}>
                      {margemPct.toFixed(0)}% {qualidade.label}
                    </span>
                  </div>
                );
              })()}
              <Campo rotulo={form.id ? "Saldo em estoque" : "Saldo inicial"}>
                <div className="flex gap-2">
                  <Input type="number" step="0.01" min="0" placeholder="0" value={form.quantidade} disabled={!!form.id} onChange={set("quantidade")} />
                  {form.id && pode("ajustar-estoque") && (
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      onClick={() => {
                        const prod = dados.find((x) => x.id === form.id);
                        if (prod) setAjuste({ p: prod, delta: "", obs: "" });
                      }}
                    >
                      <SlidersHorizontal className="mr-1 h-3.5 w-3.5" />
                      Ajustar
                    </Button>
                  )}
                </div>
              </Campo>
              <Campo rotulo="Estoque mínimo"><Input type="number" step="0.01" min="0" placeholder="1" value={form.estoqueMinimo} onChange={set("estoqueMinimo")} /></Campo>
              <Campo rotulo="Localização" className="sm:col-span-2"><Input value={form.localizacao} onChange={set("localizacao")} /></Campo>
            </div>
          )}
          <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
            {form?.id && pode("excluir") ? (
              <Button type="button" variant="destructive" onClick={() => void excluir(form)}>
                <Trash2 className="mr-1.5 h-4 w-4" />
                Excluir produto
              </Button>
            ) : <span />}
            <Button onClick={() => void salvar()}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!ajuste} onOpenChange={(v) => !v && setAjuste(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Ajustar: {ajuste?.p.nome}</DialogTitle></DialogHeader>
          {ajuste && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Saldo atual: {ajuste.p.quantidade}</p>
              <Campo rotulo="Quantidade (+ entra / − sai)"><Input type="number" step="0.01" value={ajuste.delta} onChange={(e) => setAjuste({ ...ajuste, delta: e.target.value })} /></Campo>
              <Campo rotulo="Motivo"><Input value={ajuste.obs} onChange={(e) => setAjuste({ ...ajuste, obs: e.target.value })} /></Campo>
            </div>
          )}
          <DialogFooter><Button onClick={() => void ajustar()}>Confirmar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!bipar} onOpenChange={(v) => !v && setBipar(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Bipar código de barras</DialogTitle></DialogHeader>
          {bipar && (
            <div className="space-y-3">
              <Campo rotulo="Pistola leitora (bipe agora)">
                <Input
                  autoFocus
                  className="font-mono"
                  placeholder="Aguardando leitura…"
                  value={bipar.leitura}
                  onChange={(e) => setBipar({ ...bipar, leitura: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      aplicarCodigo(bipar.leitura);
                    }
                  }}
                />
              </Campo>
              <Button type="button" variant="secondary" className="w-full" onClick={() => setBipar({ ...bipar, camera: true })}>
                <Camera className="mr-2 h-4 w-4" />Usar câmera do celular
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button disabled={!bipar?.leitura.trim()} onClick={() => bipar && aplicarCodigo(bipar.leitura)}>Usar este código</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ScannerCamera
        aberto={!!bipar?.camera}
        onFechar={() => setBipar((b) => (b ? { ...b, camera: false } : b))}
        onCodigo={onCodigoCamera}
      />
      <Dialog open={!!impMov} onOpenChange={(v) => !v && setImpMov(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Imprimir movimentações</DialogTitle></DialogHeader>
          {impMov && (
            <div className="space-y-3">
              <Campo rotulo="Período">
                <select className={SEL} value={impMov.periodo} onChange={(e) => setImpMov({ ...impMov, periodo: e.target.value as PeriodoId })}>
                  {PERIODOS.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
                </select>
              </Campo>
              {impMov.periodo === "intervalo" && (
                <div className="grid grid-cols-2 gap-3">
                  <Campo rotulo="De"><Input type="date" value={impMov.de} onChange={(e) => setImpMov({ ...impMov, de: e.target.value })} /></Campo>
                  <Campo rotulo="Até"><Input type="date" value={impMov.ate} onChange={(e) => setImpMov({ ...impMov, ate: e.target.value })} /></Campo>
                </div>
              )}
            </div>
          )}
          <DialogFooter><Button onClick={imprimirMov}><Printer className="mr-1.5 h-4 w-4" />Imprimir</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
