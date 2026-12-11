import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { MessageCircle, Pencil, Plus, Printer, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Campo, PageHeader, Tabela, TD, Vazio, erroMsg } from "@/components/app/kit";
import { gravar, novoId, useColecao } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { brl, dataHoraBR, linkWhatsApp } from "@/lib/calc";
import { totalOrdem } from "@/lib/relatorios";
import { imprimirExtratoCobranca, mensagemCobranca, type Pendencia } from "@/lib/extrato-cobranca";
import type { Cliente, ContatoCliente, Lancamento, OrdemServico, Veiculo, Venda } from "@/lib/schemas";

export const Route = createFileRoute("/clientes")({
  head: () => meta("Clientes", "Cadastro de clientes da Adriano Auto Som."),
  component: Clientes,
});

const VAZIO = { nome: "", cpfCnpj: "", telefone: "", email: "", endereco: "", cidade: "Praia Grande", observacoes: "", contatos: [] as ContatoCliente[] };

function BotaoZap({ telefone, mensagem = "", titulo = "Abrir WhatsApp" }: { telefone?: string; mensagem?: string; titulo?: string }) {
  const link = linkWhatsApp(telefone, mensagem);
  if (!link) return null;
  return (
    <a href={link} target="_blank" rel="noopener noreferrer" title={titulo} className="inline-flex h-6 w-6 items-center justify-center rounded text-emerald-600 hover:bg-muted">
      <MessageCircle className="h-4 w-4" />
    </a>
  );
}

function Clientes() {
  const { autor, pode, usuario } = useAuth();
  const { dados } = useColecao<Cliente>("clientes");
  const { dados: veiculos } = useColecao<Veiculo>("veiculos");
  const { dados: vendas } = useColecao<Venda>("vendas");
  const { dados: ordens } = useColecao<OrdemServico>("ordens");
  const { dados: lancamentos } = useColecao<Lancamento>("lancamentos");
  const [historico, setHistorico] = useState<Cliente | null>(null);
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<(typeof VAZIO & { id?: string; criadoEm?: string }) | null>(null);
  const lista = dados
    .filter((c) => {
      const termo = busca.trim().toLowerCase();
      if (!termo) return true;
      const digitos = busca.replace(/\D/g, "");
      const telDigitos = (c.telefone || "").replace(/\D/g, "");
      const cpfDigitos = (c.cpfCnpj || "").replace(/\D/g, "");
      const texto = `${c.nome} ${c.telefone || ""} ${c.cpfCnpj || ""} ${c.email || ""}`.toLowerCase();
      return (
        texto.includes(termo) ||
        (digitos.length >= 3 && telDigitos.includes(digitos)) ||
        (digitos.length >= 3 && cpfDigitos.includes(digitos))
      );
    })
    .sort((a, b) => (a.nome || "").localeCompare(b.nome || ""));
  const compras = historico
    ? [
        ...vendas
          .filter((v) => v.clienteId === historico.id)
          .map((v) => ({ id: v.id, data: v.data, doc: v.numero, origem: "Balcão", detalhe: v.itens.map((i) => `${i.quantidade}x ${i.descricao}`).join(", "), situacao: v.formaPagamento, total: v.total })),
        ...ordens
          .filter((o) => o.tipo === "os" && o.clienteId === historico.id)
          .map((o) => ({
            id: o.id,
            data: o.emissao,
            doc: o.numero,
            origem: "OS",
            detalhe: o.itens.map((i) => i.descricao).join(", "),
            situacao: o.pago
              ? o.formaPagamento === "A receber"
                ? "A receber"
                : o.formaPagamento === "Não cobrado" || totalOrdem(o) <= 0
                  ? "Não cobrado"
                  : "Pago"
              : o.status,
            total: totalOrdem(o),
          })),
      ].sort((a, b) => b.data.localeCompare(a.data))
    : [];
  const totalCompras = compras.reduce((s, c) => s + c.total, 0);
  const nomeVeiculo = (id: string) => {
    const v = veiculos.find((x) => x.id === id);
    return v ? `${[v.marca, v.modelo].filter(Boolean).join(" ")}${v.placa ? ` (${v.placa})` : ""}`.trim() : "";
  };
  const pendencias: Pendencia[] = historico
    ? [
        ...vendas
          .filter((v) => v.clienteId === historico.id && v.formaPagamento === "A receber")
          .flatMap((v) => {
            const l = lancamentos.find((x) => x.origem === "pdv" && x.referenciaId === v.id);
            const pago = l ? (l.valorPago ?? (l.pagoEm ? l.valor : 0)) : 0;
            const devido = Math.round(((l ? l.valor : v.total) - pago) * 100) / 100;
            if (devido <= 0.004) return [];
            return [{ id: v.id, data: v.data, doc: v.numero, origem: "Balcão" as const, veiculo: "", detalhe: v.itens.map((i) => `${i.quantidade}x ${i.descricao}`).join(", "), valor: devido }];
          }),
        ...ordens
          .filter((o) => o.tipo === "os" && o.clienteId === historico.id && o.status === "Entregue" && !o.pago)
          .map((o) => ({ id: o.id, data: o.emissao, doc: o.numero, origem: "OS" as const, veiculo: nomeVeiculo(o.veiculoId), detalhe: o.itens.map((i) => i.descricao).join(", "), valor: totalOrdem(o) })),
      ].sort((a, b) => a.data.localeCompare(b.data))
    : [];
  const totalDevido = pendencias.reduce((s, p) => s + p.valor, 0);
  const msgCobranca = historico ? mensagemCobranca(historico, pendencias, totalDevido) : "";
  function imprimirExtrato() {
    if (!historico) return;
    if (!imprimirExtratoCobranca(historico, pendencias, totalDevido)) toast.error("Não foi possível abrir a janela de impressão. Libere os pop-ups deste site.");
  }
  async function salvar() {
    if (!form) return;
    try {
      await gravar({ autor, escritas: [{ colecao: "clientes", registro: { ...form, contatos: form.contatos.filter((c) => c.nome.trim() || c.telefone.trim()), id: form.id ?? novoId() } }] });
      toast.success("Cliente salvo");
      setForm(null);
    } catch (e) { toast.error(erroMsg(e)); }
  }
  async function excluir(c: Cliente) {
    if (veiculos.some((v) => v.clienteId === c.id)) return void toast.error("Cliente possui veículos cadastrados.");
    if (!confirm(`Excluir ${c.nome}?`)) return;
    try { await gravar({ autor, remocoes: [{ colecao: "clientes", id: c.id, detalhe: `Cliente ${c.nome} excluído` }] }); toast.success("Excluído"); }
    catch (e) { toast.error(erroMsg(e)); }
  }
  const set = (k: Exclude<keyof typeof VAZIO, "contatos">) => (e: { target: { value: string } }) => setForm((f) => f && { ...f, [k]: e.target.value });
  return (
    <div>
      <PageHeader titulo="Clientes" descricao={`${dados.length} cadastrados`} acoes={<Button onClick={() => setForm({ ...VAZIO })}><Plus className="mr-1 h-4 w-4" />Novo cliente</Button>} />
      <Input className="mb-4 max-w-sm" placeholder="Buscar por nome, telefone ou CPF" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {lista.length === 0 ? <Vazio>Nenhum cliente encontrado.</Vazio> : (
        <Tabela cab={["Nome", "Telefone", "CPF/CNPJ", "Veículos", ""]}>
          {lista.map((c) => (
            <tr key={c.id}>
              <td className={TD}>{c.nome}</td>
              <td className={TD}>
                <div className="flex items-center gap-1">{c.telefone}<BotaoZap telefone={c.telefone} /></div>
                {(c.contatos ?? []).map((ct) => (
                  <div key={ct.id} className="flex items-center gap-1 text-xs text-muted-foreground">
                    {ct.nome}: {ct.telefone}<BotaoZap telefone={ct.telefone} titulo={`WhatsApp de ${ct.nome}`} />
                  </div>
                ))}
              </td>
              <td className={TD}>{c.cpfCnpj || "—"}</td>
              <td className={TD}>{veiculos.filter((v) => v.clienteId === c.id).map((v) => v.placa).join(", ") || "—"}</td>
              <td className={`${TD} text-right`}>
                <Button size="icon" variant="ghost" title="Histórico de compras" onClick={() => setHistorico(c)}><ShoppingBag className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => setForm({ ...VAZIO, ...c } as never)}><Pencil className="h-4 w-4" /></Button>
                {pode("excluir") && <Button size="icon" variant="ghost" onClick={() => void excluir(c)}><Trash2 className="h-4 w-4" /></Button>}
              </td>
            </tr>
          ))}
        </Tabela>
      )}
      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? "Editar cliente" : "Novo cliente"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Nome completo" className="sm:col-span-2"><Input value={form.nome} onChange={set("nome")} /></Campo>
              <Campo rotulo="Telefone"><Input value={form.telefone} onChange={set("telefone")} placeholder="(13) 99999-9999" /></Campo>
              <Campo rotulo="CPF/CNPJ"><Input value={form.cpfCnpj} onChange={set("cpfCnpj")} /></Campo>
              <Campo rotulo="E-mail" className="sm:col-span-2"><Input value={form.email} onChange={set("email")} /></Campo>
              <Campo rotulo="Endereço"><Input value={form.endereco} onChange={set("endereco")} /></Campo>
              <Campo rotulo="Cidade"><Input value={form.cidade} onChange={set("cidade")} /></Campo>
              <div className="space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">Outros contatos (ex: responsáveis da loja)</label>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setForm({ ...form, contatos: [...form.contatos, { id: novoId(), nome: "", telefone: "" }] })}><Plus className="mr-1 h-4 w-4" />Contato</Button>
                </div>
                {form.contatos.map((ct, idx) => (
                  <div key={ct.id} className="grid grid-cols-[1fr_1fr_40px] gap-2">
                    <Input placeholder="Nome (ex: Pedro)" value={ct.nome} onChange={(e) => setForm({ ...form, contatos: form.contatos.map((x, j) => (j === idx ? { ...x, nome: e.target.value } : x)) })} />
                    <Input placeholder="(13) 99999-9999" value={ct.telefone} onChange={(e) => setForm({ ...form, contatos: form.contatos.map((x, j) => (j === idx ? { ...x, telefone: e.target.value } : x)) })} />
                    <Button type="button" size="icon" variant="ghost" onClick={() => setForm({ ...form, contatos: form.contatos.filter((_, j) => j !== idx) })}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                ))}
              </div>
              <Campo rotulo="Observações" className="sm:col-span-2"><Textarea value={form.observacoes} onChange={set("observacoes")} /></Campo>
            </div>
          )}
          <DialogFooter><Button onClick={() => void salvar()}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!historico} onOpenChange={(v) => !v && setHistorico(null)}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>Histórico de compras · {historico?.nome}</DialogTitle></DialogHeader>
          {pendencias.length > 0 && (
            <section className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Pendências / A receber · {brl(totalDevido)}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={imprimirExtrato}><Printer className="mr-1 h-4 w-4" />Imprimir extrato de cobrança</Button>
                  {linkWhatsApp(historico?.telefone, msgCobranca) ? (
                    <Button asChild size="sm"><a href={linkWhatsApp(historico?.telefone, msgCobranca) ?? "#"} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-1 h-4 w-4" />Cobrar via WhatsApp</a></Button>
                  ) : (
                    <Button size="sm" disabled title="Cliente sem telefone válido"><MessageCircle className="mr-1 h-4 w-4" />Cobrar via WhatsApp</Button>
                  )}
                  {(historico?.contatos ?? []).map((ct) => (
                    <BotaoZap key={ct.id} telefone={ct.telefone} mensagem={msgCobranca} titulo={`Cobrar ${ct.nome}`} />
                  ))}
                </div>
              </div>
              <Tabela cab={["Data", "Nº", "Origem", "Veículo / Itens", "Valor"]}>
                {pendencias.map((p) => (
                  <tr key={p.id}>
                    <td className={TD}>{dataHoraBR(p.data)}</td>
                    <td className={TD}>{p.doc}</td>
                    <td className={TD}>{p.origem}</td>
                    <td className={`${TD} max-w-xs truncate`} title={p.detalhe}>{p.veiculo ? `${p.veiculo} · ` : ""}{p.detalhe}</td>
                    <td className={`${TD} whitespace-nowrap`}>{brl(p.valor)}</td>
                  </tr>
                ))}
              </Tabela>
            </section>
          )}
          <p className="text-sm text-muted-foreground">{compras.length} registro(s) · Total {brl(totalCompras)}</p>
          {compras.length === 0 ? <Vazio>Nenhuma compra registrada para este cliente.</Vazio> : (
            <Tabela cab={["Data", "Nº", "Origem", "Itens", "Situação / Pagamento", "Total"]}>
              {compras.map((c) => (
                <tr key={c.id}>
                  <td className={TD}>{dataHoraBR(c.data)}</td>
                  <td className={TD}>{c.doc}</td>
                  <td className={TD}>{c.origem}</td>
                  <td className={`${TD} max-w-xs truncate`} title={c.detalhe}>{c.detalhe}</td>
                  <td className={TD}>{c.situacao}</td>
                  <td className={`${TD} whitespace-nowrap`}>{brl(c.total)}</td>
                </tr>
              ))}
            </Tabela>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
