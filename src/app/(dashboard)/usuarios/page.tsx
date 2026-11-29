import { BotaoAjuda } from "@/components/ajuda/botao-ajuda";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireSessaoAtiva } from "@/server/auth/sessao";
import { requirePermission } from "@/server/auth/permissions";
import { listarUsuariosDaEmpresa } from "@/server/services/usuario";
import { motivosParaNaoRedefinir } from "@/server/services/senha";
import { ROTULOS_PERFIL } from "@/lib/schemas/usuario";
import { listarAcessosFiliaisDoUsuario } from "@/server/services/usuarioEmpresaFilial";
import { NovoUsuarioDialog } from "./novo-usuario-dialog";
import { PerfilForm } from "./perfil-form";
import { AcessoFilialForm } from "./acesso-filial-form";
import { ChavesApiDialog } from "./chaves-api-dialog";
import { RedefinirSenhaDialog } from "./redefinir-senha-dialog";
import { alternarAtivoUsuarioAction } from "./actions";
import { BotaoAlternarAtivo } from "../_shared/botao-alternar-ativo";

export default async function UsuariosPage() {
  const sessao = await requireSessaoAtiva();
  requirePermission(sessao.perfil, "usuario:gerenciar");

  const vinculos = await listarUsuariosDaEmpresa(sessao.empresaId);
  const motivosSemRedefinicao = await motivosParaNaoRedefinir(
    sessao,
    vinculos.map((vinculo) => vinculo.usuarioId),
  );
  const acessosPorUsuario = await Promise.all(
    vinculos.map(async (vinculo) => ({
      usuarioId: vinculo.usuarioId,
      filiais: await listarAcessosFiliaisDoUsuario(sessao, vinculo.usuarioId),
    })),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1">
            <h1 className="text-lg font-semibold">Usuários</h1>
            <BotaoAjuda tela="usuarios" />
          </div>
          <p className="text-sm text-muted-foreground">
            Pessoas com acesso a esta empresa e o perfil de cada uma.
          </p>
        </div>
        <NovoUsuarioDialog />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Perfil</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {vinculos.map((vinculo) => {
            // A própria linha não tem perfil, desativar nem redefinir senha (essa vai por Minha conta).
            const eVoce = vinculo.usuarioId === sessao.usuarioId;
            return (
              <TableRow key={vinculo.id}>
                <TableCell className="font-medium">
                  {vinculo.usuario.nome}
                  {eVoce ? <span className="ml-1 text-xs font-normal text-muted-foreground">(você)</span> : null}
                </TableCell>
                <TableCell>{vinculo.usuario.email}</TableCell>
                <TableCell>
                  {eVoce ? (
                    <span className="text-sm">{ROTULOS_PERFIL[vinculo.perfil]}</span>
                  ) : (
                    <PerfilForm usuarioId={vinculo.usuarioId} perfil={vinculo.perfil} />
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={vinculo.ativo ? "default" : "secondary"}>
                    {vinculo.ativo ? "Ativo" : "Inativo"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <ChavesApiDialog usuarioId={vinculo.usuarioId} />
                    {eVoce ? null : (
                      <>
                        <RedefinirSenhaDialog
                          usuarioId={vinculo.usuarioId}
                          nome={vinculo.usuario.nome}
                          motivoBloqueio={motivosSemRedefinicao[vinculo.usuarioId] ?? null}
                        />
                        <BotaoAlternarAtivo
                          id={vinculo.usuarioId}
                          ativo={vinculo.ativo}
                          action={alternarAtivoUsuarioAction}
                          rotuloInativar="Desativar"
                        />
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Acesso por filial</h2>
          <p className="text-sm text-muted-foreground">
            Defina quais filiais cada usuário pode ler e alterar.
          </p>
        </div>
        {acessosPorUsuario.map(({ usuarioId, filiais }) => {
          const vinculo = vinculos.find((item) => item.usuarioId === usuarioId)!;
          return (
            <Card key={usuarioId}>
              <CardHeader>
                <CardTitle>{vinculo.usuario.nome}</CardTitle>
                <CardDescription>{vinculo.usuario.email}</CardDescription>
              </CardHeader>
              <CardContent>
                {filiais.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhuma filial ativa cadastrada.</p>
                ) : (
                  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 gap-y-1">
                    <div className="text-xs font-medium text-muted-foreground">Filial</div>
                    <div className="text-xs font-medium text-muted-foreground">Leitura</div>
                    <div className="text-xs font-medium text-muted-foreground">Alteração</div>
                    {filiais.map((filial) => (
                      <AcessoFilialForm
                        key={filial.id}
                        usuarioId={usuarioId}
                        filialId={filial.id}
                        filialNome={filial.nome}
                        temAcesso={filial.usuariosFiliais[0]?.ativo ?? false}
                        podeAlterar={filial.usuariosFiliais[0]?.podeAlterar ?? false}
                        leituraTravada={usuarioId === sessao.usuarioId && filial.id === sessao.filialId}
                      />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
