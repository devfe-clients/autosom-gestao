import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Building2, KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Campo, PageHeader, SEL, Tabela, TD, erroMsg } from "@/components/app/kit";
import { gravar, useColecao } from "@/lib/db";
import { useEmpresa, type DadosEmpresa } from "@/lib/empresa";
import { useAuth } from "@/lib/auth";
import { meta } from "@/lib/meta";
import { NOME_PERFIL } from "@/lib/permissoes";
import type { Perfil, Usuario } from "@/lib/schemas";

export const Route = createFileRoute("/usuarios")({
  head: () => meta("Usuários", "Acessos da equipe da Adriano Auto Som."),
  component: Usuarios,
});

function Usuarios() {
  const { autor, usuario, criarUsuario, redefinirSenha } = useAuth();
  const { dados } = useColecao<Usuario>("usuarios");
  const empresaAtual = useEmpresa();
  const [form, setForm] = useState<{ nome: string; email: string; senha: string; perfil: Perfil; cargo: string; podeVerCusto: boolean } | null>(null);
  const [editando, setEditando] = useState<{ id: string; nome: string; email: string; perfil: Perfil; cargo: string; podeVerCusto: boolean } | null>(null);
  const [permissoesModal, setPermissoesModal] = useState<Usuario | null>(null);
  const [formEmpresa, setFormEmpresa] = useState<DadosEmpresa | null>(null);

  async function salvarPermissoes() {
    if (!permissoesModal) return;
    try {
      await gravar({
        autor,
        escritas: [
          {
            colecao: "usuarios",
            acao: "alterar",
            detalhe: `Atualizou permissões operacionais de ${permissoesModal.nome}`,
            registro: permissoesModal,
          },
        ],
      });
      toast.success(`Funções de ${permissoesModal.nome} atualizadas com sucesso`);
      setPermissoesModal(null);
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }

  async function salvarDadosEmpresa() {
    if (!formEmpresa) return;
    try {
      await gravar({
        autor,
        escritas: [{
          colecao: "empresa",
          registro: { id: "principal", ...formEmpresa },
          acao: "alterar",
          detalhe: "Atualizou dados cadastrais da empresa",
        }],
      });
      toast.success("Dados da empresa atualizados com sucesso");
      setFormEmpresa(null);
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }

  async function salvarEdicao() {
    if (!editando) return;
    const original = dados.find((u) => u.id === editando.id);
    if (!original) return;
    const perfilFinal: Perfil = original.id === usuario?.uid ? "proprietaria" : editando.perfil;
    try {
      await gravar({
        autor,
        escritas: [{
          colecao: "usuarios",
          acao: "alterar",
          detalhe: `Atualizou cadastro de ${editando.nome} (${editando.cargo || "sem cargo"})`,
          registro: {
            ...original,
            nome: editando.nome.trim(),
            email: original.email,
            perfil: perfilFinal,
            cargo: editando.cargo.trim(),
            podeVerCusto: perfilFinal === "proprietaria" ? true : editando.podeVerCusto,
          },
        }],
      });
      toast.success("Usuário atualizado com sucesso");
      setEditando(null);
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }

  async function salvar() {
    if (!form) return;
    try { await criarUsuario(form); toast.success("Usuário criado"); setForm(null); } catch (e) { toast.error(erroMsg(e)); }
  }
  async function alternar(u: Usuario) {
    if (u.id === usuario?.uid) return void toast.error("Você não pode desativar a si mesma.");
    try { await gravar({ autor, escritas: [{ colecao: "usuarios", acao: "status", detalhe: `${u.nome} ${u.ativo ? "desativado" : "reativado"}`, registro: { ...u, ativo: !u.ativo } }] }); }
    catch (e) { toast.error(erroMsg(e)); }
  }
  async function excluir(u: Usuario) {
    if (u.id === usuario?.uid) return void toast.error("Você não pode excluir seu próprio usuário.");
    if (!confirm(`Tem certeza que deseja excluir permanentemente o usuário "${u.nome}" (${u.email})? Esta ação não pode ser desfeita.`)) return;
    try {
      await gravar({
        autor,
        remocoes: [{
          colecao: "usuarios",
          id: u.id,
          detalhe: `Usuário ${u.nome} (${u.email}) excluído`,
        }],
      });
      toast.success("Usuário excluído com sucesso");
    } catch (e) {
      toast.error(erroMsg(e));
    }
  }
  async function alternarCusto(u: Usuario) {
    try {
      await gravar({
        autor,
        escritas: [{ colecao: "usuarios", acao: "alterar", detalhe: `${u.nome}: permissão de ver custo ${!u.podeVerCusto ? "liberada" : "bloqueada"}`, registro: { ...u, podeVerCusto: !u.podeVerCusto } }],
      });
      toast.success("Permissão atualizada");
    } catch (e) { toast.error(erroMsg(e)); }
  }
  async function redefinir(u: { nome: string; email: string }) {
    try {
      await redefinirSenha(u.email);
      toast.success(`E-mail de recuperação enviado para ${u.nome}! Ele receberá o link para cadastrar a nova senha.`);
    } catch (e) { toast.error(erroMsg(e)); }
  }
  return (
    <div className="space-y-4">
      <PageHeader
        titulo="Usuários e Configurações"
        acoes={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setFormEmpresa({ ...empresaAtual })}>
              <Building2 className="mr-1 h-4 w-4" />
              Dados da Empresa
            </Button>
            <Button onClick={() => setForm({ nome: "", email: "", senha: "", perfil: "funcionario", cargo: "", podeVerCusto: false })}>
              <Plus className="mr-1 h-4 w-4" />
              Novo usuário
            </Button>
          </div>
        }
      />
      <Tabela cab={["Nome", "E-mail", "Perfil", "Cargo", "Permissões", "Situação", ""]}>
        {dados.map((u) => (
          <tr key={u.id}>
            <td className={TD}>{u.nome}</td><td className={TD}>{u.email}</td><td className={TD}>{NOME_PERFIL[u.perfil]}</td><td className={TD}>{u.cargo || "—"}</td>
            <td className={TD}>
              {u.perfil === "proprietaria" ? (
                <span className="text-xs font-semibold text-muted-foreground">Acesso Total</span>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {u.podeAjustarEstoque && (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      Ajuste
                    </span>
                  )}
                  {u.podeExcluir && (
                    <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                      Excluir
                    </span>
                  )}
                  {u.podeVerCusto && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      Custo
                    </span>
                  )}
                  {!u.podeAjustarEstoque && !u.podeExcluir && !u.podeVerCusto && (
                    <span className="text-xs text-muted-foreground">Padrão</span>
                  )}
                </div>
              )}
            </td>
            <td className={TD}>{u.ativo ? "Ativo" : "Inativo"}</td>
            <td className={`${TD} whitespace-nowrap text-right space-x-1`}>
              {usuario?.perfil === "proprietaria" && u.perfil !== "proprietaria" && (
                <Button
                  size="sm"
                  variant="outline"
                  title="Gerenciar funções e permissões"
                  onClick={() => setPermissoesModal(u)}
                >
                  <ShieldCheck className="h-4 w-4 mr-1 text-primary" /> Funções
                </Button>
              )}
              {usuario?.perfil === "proprietaria" && (
                <Button
                  size="sm"
                  variant="ghost"
                  title="Editar usuário"
                  onClick={() =>
                    setEditando({
                      id: u.id,
                      nome: u.nome,
                      email: u.email,
                      perfil: u.perfil,
                      cargo: u.cargo || "",
                      podeVerCusto: !!u.podeVerCusto,
                    })
                  }
                >
                  <Pencil className="h-4 w-4 mr-1" /> Editar
                </Button>
              )}
              {usuario?.perfil === "proprietaria" && (
                <Button size="sm" variant="ghost" title="Enviar e-mail para cadastrar nova senha" onClick={() => void redefinir(u)}>
                  <KeyRound className="h-4 w-4 mr-1" /> Redefinir senha
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => void alternar(u)}>{u.ativo ? "Desativar" : "Reativar"}</Button>
              {!u.ativo && usuario?.perfil === "proprietaria" && u.id !== usuario?.uid && (
                <Button
                  size="sm"
                  variant="ghost"
                  title="Excluir permanentemente"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => void excluir(u)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </td>
          </tr>
        ))}
      </Tabela>
      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Novo usuário</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <Campo rotulo="Nome"><Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></Campo>
              <Campo rotulo="E-mail"><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Campo>
              <Campo rotulo="Senha inicial"><Input type="password" value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} /></Campo>
              <Campo rotulo="Perfil"><select className={SEL} value={form.perfil} onChange={(e) => setForm({ ...form, perfil: e.target.value as Perfil })}><option value="funcionario">Funcionário</option><option value="proprietaria">Proprietária</option></select></Campo>
              <Campo rotulo="Cargo"><Input value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} /></Campo>
              {form.perfil === "funcionario" && (
                <label className="flex items-center gap-2 pt-1 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.podeVerCusto}
                    onChange={(e) => setForm({ ...form, podeVerCusto: e.target.checked })}
                    className="rounded border-input text-primary"
                  />
                  <span>Permitir ver custos e lucros no estoque</span>
                </label>
              )}
            </div>
          )}
          <DialogFooter><Button onClick={() => void salvar()}>Criar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!editando} onOpenChange={(v) => !v && setEditando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Editar usuário</DialogTitle></DialogHeader>
          {editando && (
            <div className="space-y-3">
              <Campo rotulo="Nome"><Input value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} /></Campo>
              <Campo rotulo="E-mail (não editável)"><Input value={editando.email} readOnly disabled /></Campo>
              <Campo rotulo="Cargo"><Input value={editando.cargo} onChange={(e) => setEditando({ ...editando, cargo: e.target.value })} /></Campo>
              <Campo rotulo="Perfil">
                <select
                  className={SEL}
                  value={editando.perfil}
                  disabled={editando.id === usuario?.uid}
                  onChange={(e) => setEditando({ ...editando, perfil: e.target.value as Perfil })}
                >
                  <option value="funcionario">Funcionário</option>
                  <option value="proprietaria">Proprietária</option>
                </select>
              </Campo>
              {editando.perfil === "funcionario" && (
                <label className="flex items-center gap-2 pt-1 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editando.podeVerCusto}
                    onChange={(e) => setEditando({ ...editando, podeVerCusto: e.target.checked })}
                    className="rounded border-input text-primary"
                  />
                  <span>Permitir ver custos e lucros no estoque</span>
                </label>
              )}
            </div>
          )}
          <DialogFooter>
            {editando && (
              <Button type="button" variant="outline" onClick={() => void redefinir(dados.find((x) => x.id === editando.id) ?? editando)}>
                Redefinir senha
              </Button>
            )}
            <Button onClick={() => void salvarEdicao()}>Salvar alterações</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!permissoesModal} onOpenChange={(v) => !v && setPermissoesModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Funções liberadas · {permissoesModal?.nome}</DialogTitle>
          </DialogHeader>
          {permissoesModal && (
            <div className="space-y-4 py-1">
              <p className="text-xs text-muted-foreground">
                Marque quais ações operacionais você quer liberar especificamente para {permissoesModal.nome}:
              </p>
              <div className="space-y-3 rounded-lg border p-4 bg-muted/20">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-input text-primary"
                    checked={permissoesModal.podeAjustarEstoque ?? false}
                    onChange={(e) =>
                      setPermissoesModal({ ...permissoesModal, podeAjustarEstoque: e.target.checked })
                    }
                  />
                  <div>
                    <span className="text-sm font-semibold text-foreground">Ajustar saldo no estoque</span>
                    <p className="text-xs text-muted-foreground">
                      Permite corrigir a quantidade de produtos com motivo e registro em auditoria.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-input text-primary"
                    checked={permissoesModal.podeExcluir ?? false}
                    onChange={(e) =>
                      setPermissoesModal({ ...permissoesModal, podeExcluir: e.target.checked })
                    }
                  />
                  <div>
                    <span className="text-sm font-semibold text-foreground">Excluir produtos, OS e cadastros</span>
                    <p className="text-xs text-muted-foreground">
                      Permite apagar mercadorias cadastradas erradas, ordens de serviço sem financeiro e clientes.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded border-input text-primary"
                    checked={permissoesModal.podeVerCusto ?? false}
                    onChange={(e) =>
                      setPermissoesModal({ ...permissoesModal, podeVerCusto: e.target.checked })
                    }
                  />
                  <div>
                    <span className="text-sm font-semibold text-foreground">Ver custos e lucros no estoque</span>
                    <p className="text-xs text-muted-foreground">
                      Permite ver quanto foi pago pelo produto e a porcentagem de margem de lucro.
                    </p>
                  </div>
                </label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPermissoesModal(null)}>
              Cancelar
            </Button>
            <Button onClick={() => void salvarPermissoes()}>Salvar funções</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={formEmpresa !== null} onOpenChange={(aberto) => !aberto && setFormEmpresa(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Dados cadastrais da empresa</DialogTitle>
          </DialogHeader>
          {formEmpresa && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Nome fantasia">
                <Input value={formEmpresa.nomeFantasia} onChange={(e) => setFormEmpresa({ ...formEmpresa, nomeFantasia: e.target.value })} />
              </Campo>
              <Campo rotulo="Razão social">
                <Input value={formEmpresa.razaoSocial} onChange={(e) => setFormEmpresa({ ...formEmpresa, razaoSocial: e.target.value })} />
              </Campo>
              <Campo rotulo="CNPJ">
                <Input value={formEmpresa.cnpj} onChange={(e) => setFormEmpresa({ ...formEmpresa, cnpj: e.target.value })} />
              </Campo>
              <Campo rotulo="Telefone / WhatsApp">
                <Input value={formEmpresa.telefone} onChange={(e) => setFormEmpresa({ ...formEmpresa, telefone: e.target.value })} />
              </Campo>
              <Campo rotulo="Endereço (Rua e número)" className="sm:col-span-2">
                <Input value={formEmpresa.endereco} onChange={(e) => setFormEmpresa({ ...formEmpresa, endereco: e.target.value })} />
              </Campo>
              <Campo rotulo="Cidade / UF">
                <Input value={formEmpresa.cidade} onChange={(e) => setFormEmpresa({ ...formEmpresa, cidade: e.target.value })} />
              </Campo>
              <Campo rotulo="E-mail de contato">
                <Input value={formEmpresa.email} onChange={(e) => setFormEmpresa({ ...formEmpresa, email: e.target.value })} />
              </Campo>
              <Campo rotulo="Slogan / Ramo" className="sm:col-span-2">
                <Input value={formEmpresa.slogan} onChange={(e) => setFormEmpresa({ ...formEmpresa, slogan: e.target.value })} />
              </Campo>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormEmpresa(null)}>Cancelar</Button>
            <Button onClick={() => void salvarDadosEmpresa()}>Salvar dados</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
