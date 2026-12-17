import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Campo, PageHeader, SEL, Tabela, TD, Vazio, erroMsg } from "@/components/app/kit";
import { gravar, novoId, useColecao, type Registro } from "@/lib/db";
import { useAuth } from "@/lib/auth";
import { meta } from "@/lib/meta";
import type { Cliente, OrdemServico, Veiculo } from "@/lib/schemas";

export const Route = createFileRoute("/veiculos")({
  head: () => meta("Veículos", "Veículos dos clientes, com placa e histórico de serviços."),
  component: Veiculos,
});

const VAZIO = { clienteId: "", placa: "", marca: "", modelo: "", ano: "", cor: "", observacoes: "" };

const MARCAS_POPULARES = [
  "Volkswagen", "Fiat", "Chevrolet", "Ford", "Hyundai", "Toyota", "Honda", "Renault", "Jeep", "Nissan",
  "BYD", "Citroën", "Peugeot", "BMW", "Mercedes-Benz", "Chery", "Mitsubishi", "Kia", "Audi", "Volvo",
  "GWM", "RAM", "Land Rover", "Suzuki", "JAC", "Porsche", "Dodge", "Mini", "Lexus", "Subaru", "Troller", "Iveco",
];

const MODELOS: Record<string, string[]> = {
  Volkswagen: ["Gol", "Voyage", "Fox", "Polo", "Virtus", "T-Cross", "Nivus", "Taos", "Tera", "Saveiro", "Amarok", "Up!", "Jetta", "Golf", "Tiguan", "Fusca", "Kombi", "Parati", "Santana", "Passat"],
  Fiat: ["Uno", "Mobi", "Argo", "Cronos", "Palio", "Siena", "Grand Siena", "Strada", "Toro", "Pulse", "Fastback", "Fiorino", "Doblò", "Punto", "Idea", "Weekend", "Ducato", "Titano", "Marea", "Bravo"],
  Chevrolet: ["Onix", "Onix Plus", "Prisma", "Celta", "Corsa", "Classic", "Cobalt", "Spin", "Tracker", "Montana", "S10", "Cruze", "Equinox", "Trailblazer", "Agile", "Astra", "Vectra", "Meriva", "Zafira", "Spark"],
  Ford: ["Ka", "Ka Sedan", "Fiesta", "Focus", "EcoSport", "Ranger", "Territory", "Bronco Sport", "Maverick", "Fusion", "Edge", "Courier", "F-250", "Mustang", "Escort"],
  Hyundai: ["HB20", "HB20S", "Creta", "Tucson", "ix35", "Santa Fe", "i30", "Azera", "Elantra", "Kona", "HR"],
  Toyota: ["Corolla", "Corolla Cross", "Yaris", "Yaris Sedan", "Etios", "Hilux", "SW4", "RAV4", "Camry", "Prius"],
  Honda: ["Civic", "City", "Fit", "HR-V", "WR-V", "CR-V", "ZR-V", "Accord"],
  Renault: ["Kwid", "Sandero", "Logan", "Stepway", "Duster", "Oroch", "Captur", "Kardian", "Clio", "Fluence", "Symbol", "Megane", "Master"],
  Jeep: ["Renegade", "Compass", "Commander", "Wrangler", "Grand Cherokee", "Cherokee"],
  Nissan: ["Kicks", "Versa", "March", "Sentra", "Frontier", "Livina", "Tiida"],
  BYD: ["Dolphin", "Dolphin Mini", "Song Plus", "Song Pro", "Seal", "Yuan Plus", "Han", "Tan", "King", "Shark"],
  "Citroën": ["C3", "C3 Aircross", "C4 Cactus", "C4 Lounge", "Aircross", "Basalt", "Xsara Picasso", "Jumpy", "Berlingo"],
  Peugeot: ["208", "2008", "3008", "206", "207", "307", "308", "408", "Partner", "Expert", "Boxer"],
  BMW: ["116i", "118i", "320i", "330e", "530e", "X1", "X3", "X5", "X6"],
  "Mercedes-Benz": ["Classe A", "Classe C", "Classe E", "CLA", "GLA", "GLC", "Sprinter", "Vito"],
  Chery: ["Tiggo 2", "Tiggo 3X", "Tiggo 5X", "Tiggo 7", "Tiggo 8", "Arrizo 5", "Arrizo 6", "QQ", "Celer"],
  Mitsubishi: ["L200 Triton", "Pajero", "Pajero Sport", "Pajero TR4", "ASX", "Outlander", "Eclipse Cross", "Lancer"],
  Kia: ["Sportage", "Cerato", "Picanto", "Soul", "Sorento", "Stonic", "Seltos", "Bongo"],
  Audi: ["A3", "A4", "A5", "Q3", "Q5", "Q7", "Q8"],
  Volvo: ["XC40", "XC60", "XC90", "EX30"],
  GWM: ["Haval H6", "Haval Jolion", "Ora 03", "Poer"],
  RAM: ["Rampage", "1500", "2500", "3500"],
  "Land Rover": ["Range Rover Evoque", "Range Rover Velar", "Discovery Sport", "Defender"],
  Suzuki: ["Jimny", "Vitara", "Swift", "S-Cross"],
};

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const APELIDOS: Record<string, string> = { vw: "Volkswagen", volks: "Volkswagen", gm: "Chevrolet", mercedes: "Mercedes-Benz", "mercedes benz": "Mercedes-Benz", "caoa chery": "Chery" };

// Corrige a grafia de marcas conhecidas ("fiat" → "Fiat", "vw" → "Volkswagen"); marcas desconhecidas ficam como digitadas.
function marcaCanonica(txt: string) {
  const n = norm(txt);
  if (!n) return "";
  return APELIDOS[n] ?? MARCAS_POPULARES.find((m) => norm(m) === n) ?? txt.trim();
}

function unicos(lista: string[]) {
  const mapa = new Map<string, string>();
  for (const s of lista) {
    const t = s.trim();
    if (t && !mapa.has(norm(t))) mapa.set(norm(t), t);
  }
  return [...mapa.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

function Veiculos() {
  const { autor, pode } = useAuth();
  const { dados } = useColecao<Veiculo>("veiculos");
  const { dados: clientes } = useColecao<Cliente>("clientes");
  const { dados: ordens } = useColecao<OrdemServico>("ordens");
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<(typeof VAZIO & { id?: string }) | null>(null);
  const cli = (id: string) => clientes.find((c) => c.id === id);
  const nomeCli = (id: string) => cli(id)?.nome ?? "—";
  const lista = dados.filter((v) => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return true;
    const c = cli(v.clienteId);
    const digitos = busca.replace(/\D/g, "");
    const telDigitos = (c?.telefone || "").replace(/\D/g, "");
    const texto = `${v.placa || ""} ${v.modelo} ${v.marca} ${c?.nome ?? ""} ${c?.telefone ?? ""}`.toLowerCase();
    return (
      texto.includes(termo) ||
      (digitos.length >= 3 && telDigitos.includes(digitos))
    );
  });
  const normalizarPlaca = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const placaDigitada = normalizarPlaca(form?.placa || "");
  const veiculoExistente = placaDigitada
    ? dados.find((v) => v.id !== form?.id && normalizarPlaca(v.placa || "") === placaDigitada)
    : null;

  async function salvar() {
    if (!form) return;
    const placaLimpa = normalizarPlaca(form.placa || "");
    if (placaLimpa) {
      const duplicado = dados.find(
        (v) => v.id !== form.id && normalizarPlaca(v.placa || "") === placaLimpa,
      );
      if (duplicado) {
        const dono = nomeCli(duplicado.clienteId);
        const desc = [duplicado.marca, duplicado.modelo].filter(Boolean).join(" ") || "Veículo";
        return void toast.error(
          `A placa ${form.placa.toUpperCase()} já está cadastrada para o cliente ${dono} (${desc}). Não é permitido cadastrar a mesma placa duas vezes.`,
        );
      }
    }
    try {
      const anoNum = form.ano.trim() ? Number(form.ano.trim()) : undefined;
      const { ano: _anoForm, ...resto } = form;
      const registro: Registro = {
        ...resto,
        id: form.id ?? novoId(),
        placa: form.placa.trim().toUpperCase(),
        ...(anoNum !== undefined ? { ano: anoNum } : {}),
      };
      await gravar({ autor, escritas: [{ colecao: "veiculos", registro }] });
      toast.success("Veículo salvo");
      setForm(null);
    } catch (e) { toast.error(erroMsg(e)); }
  }
  async function excluir(v: Veiculo) {
    const nome = v.placa || [v.marca, v.modelo].filter(Boolean).join(" ") || "este veículo";
    const vinculadas = ordens.filter((o) => o.veiculoId === v.id);
    const ativas = vinculadas.filter((o) =>
      o.tipo === "os"
        ? o.status !== "Entregue" && o.status !== "Cancelada"
        : o.situacaoOrcamento === "Pendente" || o.situacaoOrcamento === "Aprovado",
    );
    if (ativas.length) return void toast.error(`Veículo possui OS/orçamento ativo: ${ativas.map((o) => o.numero).join(", ")}. Finalize ou exclua antes.`);
    const aviso = vinculadas.length ? `\n\n${vinculadas.length} OS/orçamento(s) antigo(s) continuam no sistema, mas ficam sem veículo.` : "";
    if (!confirm(`Excluir ${nome}?${aviso}`)) return;
    try {
      await gravar({ autor, remocoes: [{ colecao: "veiculos", id: v.id, detalhe: `Veículo ${nome} excluído` }] });
      toast.success("Veículo excluído");
    } catch (e) { toast.error(erroMsg(e)); }
  }
  const set = (k: keyof typeof VAZIO) => (e: { target: { value: string } }) => setForm((f) => f && { ...f, [k]: e.target.value });
  // Sugestões = lista popular + o que já existe cadastrado no sistema
  const marcasSugeridas = unicos([...MARCAS_POPULARES, ...dados.map((v) => marcaCanonica(v.marca ?? ""))]);
  const marcaAtual = marcaCanonica(form?.marca ?? "");
  const modelosSugeridos = unicos([
    ...(marcaAtual ? MODELOS[marcaAtual] ?? [] : Object.values(MODELOS).flat()),
    ...dados
      .filter((v) => !marcaAtual || norm(marcaCanonica(v.marca ?? "")) === norm(marcaAtual))
      .map((v) => v.modelo ?? ""),
  ]);
  return (
    <div>
      <PageHeader titulo="Veículos" descricao={`${dados.length} cadastrados`} acoes={<Button onClick={() => setForm({ ...VAZIO })}><Plus className="mr-1 h-4 w-4" />Novo veículo</Button>} />
      <Input className="mb-4 max-w-sm" placeholder="Buscar por placa, modelo ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
      {lista.length === 0 ? <Vazio>Nenhum veículo encontrado.</Vazio> : (
        <Tabela cab={["Placa", "Veículo", "Ano", "Cliente", "OS", ""]}>
          {lista.map((v) => (
            <tr key={v.id}>
              <td className={`${TD} font-mono font-semibold`}>{v.placa || "—"}</td>
              <td className={TD}>{v.marca} {v.modelo} {v.cor && `· ${v.cor}`}</td>
              <td className={TD}>{v.ano || "—"}</td>
              <td className={TD}>{nomeCli(v.clienteId)}</td>
              <td className={TD}>{ordens.filter((o) => o.veiculoId === v.id).length}</td>
              <td className={`${TD} text-right`}>
                <Button size="icon" variant="ghost" onClick={() => setForm({ ...VAZIO, ...v, ano: v.ano ? String(v.ano) : "", cor: v.cor ?? "", observacoes: v.observacoes ?? "" })}><Pencil className="h-4 w-4" /></Button>
                {pode("excluir") && <Button size="icon" variant="ghost" onClick={() => void excluir(v)}><Trash2 className="h-4 w-4" /></Button>}
              </td>
            </tr>
          ))}
        </Tabela>
      )}
      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? "Editar veículo" : "Novo veículo"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Cliente" className="sm:col-span-2">
                <select className={SEL} value={form.clienteId} onChange={set("clienteId")}>
                  <option value="">Selecione…</option>
                  {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              </Campo>
              <Campo rotulo="Placa (opcional)">
                <Input value={form.placa} onChange={set("placa")} className="font-mono uppercase" placeholder="ABC1234 ou ABC1D23" />
                {veiculoExistente && (
                  <p className="mt-1 text-xs font-semibold text-destructive">
                    ⚠️ Placa já cadastrada para {nomeCli(veiculoExistente.clienteId)} ({[veiculoExistente.marca, veiculoExistente.modelo].filter(Boolean).join(" ") || "Veículo"}).
                  </p>
                )}
              </Campo>
              <Campo rotulo="Ano (opcional)">
                <Input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  placeholder="Ex: 2020"
                  value={form.ano}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, "").slice(0, 4);
                    setForm((f) => f && { ...f, ano: val });
                  }}
                />
              </Campo>
              <Campo rotulo="Marca (opcional)">
                <Input
                  value={form.marca}
                  onChange={set("marca")}
                  onBlur={() => setForm((f) => f && { ...f, marca: marcaCanonica(f.marca) })}
                  list="sugestoes-marcas"
                  autoComplete="off"
                  placeholder="Digite ou escolha"
                />
                <datalist id="sugestoes-marcas">{marcasSugeridas.map((m) => <option key={m} value={m} />)}</datalist>
              </Campo>
              <Campo rotulo="Modelo (opcional)">
                <Input
                  value={form.modelo}
                  onChange={set("modelo")}
                  list="sugestoes-modelos"
                  autoComplete="off"
                  placeholder={marcaAtual ? `Modelos ${marcaAtual}` : "Digite ou escolha"}
                />
                <datalist id="sugestoes-modelos">{modelosSugeridos.map((m) => <option key={m} value={m} />)}</datalist>
              </Campo>
              <Campo rotulo="Cor"><Input value={form.cor} onChange={set("cor")} /></Campo>
              <Campo rotulo="Observações"><Input value={form.observacoes} onChange={set("observacoes")} /></Campo>
            </div>
          )}
          <DialogFooter><Button onClick={() => void salvar()}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
