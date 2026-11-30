// src/app/(dashboard)/financeiro/conciliacao/page.tsx
// Espelhado na ajuda (src/ajuda/conciliacao/cenas.tsx): mudou rótulo, coluna ou botão? Ajuste a ajuda junto.
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireSessaoAtiva } from "@/server/auth/sessao";
import { requirePermission, podeEscreverConciliacao } from "@/server/auth/permissions";
import { listarLinhasExtrato } from "@/server/services/conciliacao";
import { listarContasBancarias } from "@/server/services/contaBancaria";
import { listarCategoriasFinanceiras } from "@/server/services/categoriaFinanceira";
import { listarCentrosCusto } from "@/server/services/centroCusto";
import { listarCentrosLucro } from "@/server/services/centroLucro";
import { listarSafras } from "@/server/services/safra";
import { listarProjetos } from "@/server/services/projeto";
import { encerradosPorUltimo } from "@/lib/encerradosPorUltimo";
import { STATUS_LINHA_EXTRATO } from "@/lib/schemas/enums";
import type { StatusLinhaExtrato } from "@prisma/client";
import { STATUS_LABEL } from "./status-label";
import { FiltroStatus } from "./filtro-status";
import { ImportarExtratoDialogForm } from "./importar-extrato-dialog-form";
import { ReconciliarPendentesButton } from "./reconciliar-pendentes-button";
import { LinhaExtratoActions } from "./linha-extrato-actions";
import { ExportarLinks } from "../../_shared/exportar-links";
import { formatarData, formatarMoeda } from "@/lib/formatacao";
import { nomeDaContaBancaria } from "@/lib/contaBancaria";
import { BotaoAjuda } from "@/components/ajuda/botao-ajuda";

function statusValido(valor: string | undefined): StatusLinhaExtrato | undefined {
  return STATUS_LINHA_EXTRATO.includes(valor as (typeof STATUS_LINHA_EXTRATO)[number])
    ? (valor as StatusLinhaExtrato)
    : undefined;
}

export default async function ConciliacaoPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sessao = await requireSessaoAtiva();
  requirePermission(sessao.perfil, "conciliacao:ler");
  const podeEscrever = podeEscreverConciliacao(sessao.perfil, sessao.podeAlterarFilial);

  const { status } = await searchParams;
  const statusFiltro = statusValido(status);

  const [linhas, contasBancarias, categorias, centrosCusto, centrosLucro, safras, projetos] = await Promise.all([
    listarLinhasExtrato(sessao.filialId, undefined, statusFiltro),
    listarContasBancarias(sessao.filialId),
    listarCategoriasFinanceiras(sessao.filialId),
    listarCentrosCusto(sessao.filialId),
    listarCentrosLucro(sessao.filialId),
    listarSafras(sessao.filialId).then((lista) => encerradosPorUltimo(lista, "encerrada")),
    listarProjetos(sessao.filialId).then((lista) => encerradosPorUltimo(lista, "encerrado")),
  ]);

  // Conta Caixa (dinheiro em espécie) não tem extrato para importar.
  const opcoesContasBancarias = contasBancarias.filter((conta) => conta.tipo !== "CAIXA").map((conta) => ({
    id: conta.id,
    nome: nomeDaContaBancaria(conta),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1">
            <h1 className="text-lg font-semibold">Conciliação bancária</h1>
            <BotaoAjuda tela="conciliacao" />
          </div>
          <p className="text-sm text-muted-foreground">
            Importe o extrato (OFX) e concilie com os lançamentos já registrados.
          </p>
        </div>
        {podeEscrever && (
          <div className="flex items-start gap-2">
            <ReconciliarPendentesButton />
            <ImportarExtratoDialogForm contasBancarias={opcoesContasBancarias} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <FiltroStatus />
        <ExportarLinks
          baseHref="/financeiro/conciliacao/export"
          queryString={statusFiltro ? `status=${statusFiltro}` : undefined}
        />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Data</TableHead>
            <TableHead>Conta</TableHead>
            <TableHead>Histórico</TableHead>
            <TableHead>Valor</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {linhas.map((linha) => (
            <TableRow key={linha.id}>
              <TableCell>{formatarData(linha.data)}</TableCell>
              <TableCell>
                {nomeDaContaBancaria(linha.contaBancaria)}
              </TableCell>
              <TableCell>{linha.historico}</TableCell>
              <TableCell>{formatarMoeda(linha.valor)}</TableCell>
              <TableCell>
                <Badge variant={linha.status === "CONCILIADO" ? "default" : "secondary"}>
                  {STATUS_LABEL[linha.status] ?? linha.status}
                </Badge>
              </TableCell>
              <TableCell className="text-right">
                <LinhaExtratoActions
                  linhaExtratoId={linha.id}
                  status={linha.status}
                  grupo={
                    linha.grupoConciliacao
                      ? {
                          linhas: linha.grupoConciliacao._count.linhas,
                          lancamentos: linha.grupoConciliacao.lancamentos.map((l) => l.descricao),
                        }
                      : null
                  }
                  podeEscrever={podeEscrever}
                  categorias={categorias.filter((c) => c.ativo)}
                  centrosCusto={centrosCusto.filter((c) => c.ativo)}
                  centrosLucro={centrosLucro.filter((c) => c.ativo)}
                  safras={safras.filter((s) => s.ativo)}
                  projetos={projetos.filter((p) => p.ativo)}
                  valorLinha={Math.abs(Number(linha.valor))}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
