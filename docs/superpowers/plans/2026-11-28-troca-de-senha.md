# Troca e redefinição de senha Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a pessoa troca a própria senha em "Minha conta", o Administrador redefine a senha na tela de Usuários
(senha temporária gerada, troca obrigatória no próximo login) e o usuário novo troca a senha inicial no primeiro
acesso. Item 43 do backlog.

**Architecture:** dois campos em `Usuario` (`trocarSenha`, `senhaAlteradaEm`). O callback `session` do Auth.js,
que já relê o usuário a cada requisição, derruba o token emitido antes da última mudança de senha (comparando com
`token.emitidoEm`, gravado só no login) e expõe `trocarSenha`. `requireUsuarioAutenticado` manda para
`/minha-conta` enquanto a troca estiver pendente. Regras em `src/server/services/senha.ts`, com as partes puras
(geração da senha, comparação do token, regra de quem redefine) testáveis sem banco.

**Tech Stack:** Next.js (App Router, server actions), Auth.js v5 (Credentials + JWT), Prisma/Postgres, Zod 4,
bcryptjs, Vitest, componentes Base UI em `src/components/ui`.

**Spec:** `docs/superpowers/specs/2026-11-28-troca-de-senha-design.md`

## Global Constraints

- Textos de tela, ajuda, mensagens e commits em português do Brasil.
- Senha nova: no mínimo 8 caracteres (mesma regra de `criarUsuarioSchema`).
- Senha temporária: 12 caracteres, gerada com `crypto.randomInt`, sem `0 O o 1 l I`.
- Mensagem de recusa (outra empresa): `Este usuário também acessa empresas que você não administra. Ele mesmo deve trocar a senha em Minha conta.`
- Mensagem de recusa (própria conta): `Para trocar a sua senha, use Minha conta.`
- Senha atual errada: `Senha atual incorreta`.
- Auditoria: entidade `Usuario`, ações `TROCAR_SENHA` e `REDEFINIR_SENHA`. **Nunca** gravar senha nem hash em
  auditoria, log ou retorno de action (a senha temporária só volta no retorno da redefinição).
- Não rodar Prettier em arquivo existente; formatar à mão, linhas até ~120 colunas. Preferir a ferramenta Edit
  (arquivos com CRLF).
- Rodar testes pelo PowerShell: `Set-Location D:\Projetos\nx-control-erp; npx vitest run <arquivo>`. Os testes
  usam o Postgres de dev (docker `nx-control-erp-db`).
- Commits terminam com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Branch `feat/troca-de-senha` (sem upstream; não fazer push).
- A tela de Usuários é espelhada na ajuda (`src/ajuda/usuarios/cenas.tsx`): mudou a tela, ajuste a cena (Task 7).

## Arquivos

| Arquivo | Papel |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261128120000_troca_de_senha/` | campos `trocarSenha`, `senhaAlteradaEm` |
| `src/server/auth/senhaTemporaria.ts` (novo) | `gerarSenhaTemporaria`, `ALFABETO_SENHA_TEMPORARIA` |
| `src/server/auth/tokenDaSenha.ts` (novo) | `tokenAnteriorASenha` (pura) |
| `src/server/services/senha.ts` (novo) | `trocarPropriaSenha`, `redefinirSenha`, `motivosParaNaoRedefinir`, `motivoSemRedefinicao` |
| `src/server/services/usuario.ts` | usuário novo nasce com `trocarSenha: true` |
| `src/server/auth/config.ts`, `types.d.ts`, `sessao.ts` | sessão invalidada, `trocarSenha`, redirecionamento |
| `src/lib/schemas/usuario.ts` | `trocarSenhaSchema` |
| `src/lib/auditoria/rotulos.ts` | rótulos novos |
| `src/app/minha-conta/` (novo) | página, form, action |
| `src/app/(dashboard)/layout.tsx` | link "Minha conta" |
| `src/app/(dashboard)/usuarios/` | `RedefinirSenhaDialog`, action, coluna Ações |
| `src/ajuda/usuarios/*` | roteiro `redefinir-senha`, dica da senha inicial |
| `docs/backlog.md` | 43 feito, item 67 novo |

---

### Task 1: Campos no banco e usuário novo com troca obrigatória

**Files:**
- Modify: `prisma/schema.prisma` (model `Usuario`, perto da linha 178)
- Create: `prisma/migrations/20261128120000_troca_de_senha/migration.sql`
- Modify: `src/server/services/usuario.ts` (`criarUsuarioEVincular`, `tx.usuario.create`)
- Test: `src/server/services/usuario.test.ts`

**Interfaces:**
- Produces: `Usuario.trocarSenha: boolean` (padrão `false`), `Usuario.senhaAlteradaEm: Date | null` no Prisma Client.

- [ ] **Step 1: Schema**

No `model Usuario`, depois de `ativo        Boolean  @default(true)`:

```prisma
  /// A pessoa precisa definir uma senha nova antes de usar o sistema (usuário novo ou senha redefinida).
  trocarSenha     Boolean   @default(false)
  /// Última troca ou redefinição; sessões emitidas antes disso deixam de valer.
  senhaAlteradaEm DateTime?
```

(Alinhe as colunas à mão com as linhas vizinhas. Não rode `prisma format`.)

- [ ] **Step 2: Migration**

PowerShell, na raiz:

```powershell
New-Item -ItemType Directory -Force prisma/migrations/20261128120000_troca_de_senha
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script --output prisma/migrations/20261128120000_troca_de_senha/migration.sql
```

O SQL esperado (confira; nada além disto):

```sql
ALTER TABLE "usuarios" ADD COLUMN     "senhaAlteradaEm" TIMESTAMP(3),
ADD COLUMN     "trocarSenha" BOOLEAN NOT NULL DEFAULT false;
```

Depois:

```powershell
npx prisma migrate deploy
npx prisma generate
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

Expected: o último comando sai com código 0 (sem diferença).

- [ ] **Step 3: Teste que falha**

Em `src/server/services/usuario.test.ts`, dentro do `describe("usuario")`, um `describe` novo:

```ts
  describe("troca de senha no primeiro acesso", () => {
    test("usuário novo nasce com troca obrigatória; vincular quem já existe não mexe nisso", async () => {
      const sufixo = Math.random().toString(36).slice(2, 10);
      const { usuario } = await criarUsuarioEVincular(sessaoAdministrador, {
        nome: "Novo Com Troca",
        email: `novo-troca-${sufixo}@teste.local`,
        senha: "SenhaInicial1",
        perfil: "CONSULTA",
        concederAcessoFilialAtiva: false,
        podeAlterarFilialAtiva: false,
      });
      usuariosCriadosIds.push(usuario.id);
      expect(usuario.trocarSenha).toBe(true);

      const existente = await prisma.usuario.create({
        data: { nome: "Já Existe", email: `ja-existe-${sufixo}@teste.local`, senhaHash: "x" },
      });
      usuariosCriadosIds.push(existente.id);
      await criarUsuarioEVincular(sessaoAdministrador, {
        email: existente.email,
        perfil: "CONSULTA",
        concederAcessoFilialAtiva: false,
        podeAlterarFilialAtiva: false,
      });
      const depois = await prisma.usuario.findUniqueOrThrow({ where: { id: existente.id } });
      expect(depois.trocarSenha).toBe(false);
    });
  });
```

- [ ] **Step 4: Rodar e ver falhar**

Run: `npx vitest run src/server/services/usuario.test.ts`
Expected: FAIL em `expect(usuario.trocarSenha).toBe(true)` (recebe `false`).

- [ ] **Step 5: Implementar**

Em `criarUsuarioEVincular`, troque o `create`:

```ts
      usuario = await tx.usuario.create({
        // A senha inicial é conhecida por quem cadastrou: a pessoa define a dela no primeiro acesso.
        data: {
          nome: dados.nome,
          email: dados.email,
          senhaHash: await hashSenha(dados.senha),
          trocarSenha: true,
        },
      });
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npx vitest run src/server/services/usuario.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20261128120000_troca_de_senha src/server/services/usuario.ts src/server/services/usuario.test.ts
git commit -m "feat: usuário novo troca a senha inicial no primeiro acesso (item 43)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Senha temporária e comparação do token (funções puras)

**Files:**
- Create: `src/server/auth/senhaTemporaria.ts`, `src/server/auth/senhaTemporaria.test.ts`
- Create: `src/server/auth/tokenDaSenha.ts`, `src/server/auth/tokenDaSenha.test.ts`

**Interfaces:**
- Produces:
  - `ALFABETO_SENHA_TEMPORARIA: string`
  - `gerarSenhaTemporaria(): string` (12 caracteres, ao menos uma maiúscula, uma minúscula e um dígito)
  - `tokenAnteriorASenha(emitidoEm: number | undefined, senhaAlteradaEm: Date | null): boolean`
    (`emitidoEm` em segundos desde a época)

- [ ] **Step 1: Testes que falham**

`src/server/auth/senhaTemporaria.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { ALFABETO_SENHA_TEMPORARIA, gerarSenhaTemporaria } from "./senhaTemporaria";

describe("gerarSenhaTemporaria", () => {
  test("o alfabeto não tem caracteres que se confundem", () => {
    for (const ambiguo of ["0", "O", "o", "1", "l", "I"]) expect(ALFABETO_SENHA_TEMPORARIA).not.toContain(ambiguo);
  });

  test("12 caracteres do alfabeto, com maiúscula, minúscula e dígito", () => {
    for (let i = 0; i < 200; i++) {
      const senha = gerarSenhaTemporaria();
      expect(senha).toHaveLength(12);
      for (const c of senha) expect(ALFABETO_SENHA_TEMPORARIA).toContain(c);
      expect(senha).toMatch(/[A-Z]/);
      expect(senha).toMatch(/[a-z]/);
      expect(senha).toMatch(/[0-9]/);
    }
  });

  test("não repete", () => {
    const senhas = new Set(Array.from({ length: 100 }, () => gerarSenhaTemporaria()));
    expect(senhas.size).toBe(100);
  });
});
```

`src/server/auth/tokenDaSenha.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { tokenAnteriorASenha } from "./tokenDaSenha";

// Troca às 12:00:10,900: o segundo da troca é o das 12:00:10.
const ALTERADA = new Date("2026-11-28T12:00:10.900Z");
const SEGUNDO = Math.floor(ALTERADA.getTime() / 1000);

describe("tokenAnteriorASenha", () => {
  test("senha nunca alterada: o token vale", () => {
    expect(tokenAnteriorASenha(SEGUNDO - 1000, null)).toBe(false);
    expect(tokenAnteriorASenha(undefined, null)).toBe(false);
  });

  test("token emitido antes da troca não vale", () => {
    expect(tokenAnteriorASenha(SEGUNDO - 1, ALTERADA)).toBe(true);
  });

  test("token emitido no mesmo segundo ou depois vale (quem trocou recebe token novo)", () => {
    expect(tokenAnteriorASenha(SEGUNDO, ALTERADA)).toBe(false);
    expect(tokenAnteriorASenha(SEGUNDO + 5, ALTERADA)).toBe(false);
  });

  test("token sem data de emissão (anterior a esta versão) não vale depois de uma troca", () => {
    expect(tokenAnteriorASenha(undefined, ALTERADA)).toBe(true);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/server/auth/senhaTemporaria.test.ts src/server/auth/tokenDaSenha.test.ts`
Expected: FAIL (módulos não existem).

- [ ] **Step 3: Implementar**

`src/server/auth/senhaTemporaria.ts`:

```ts
import { randomInt } from "node:crypto";

/** Sem 0/O/o, 1/l/I (e i, por parecer com l em algumas fontes): a senha é lida e digitada por uma pessoa. */
export const ALFABETO_SENHA_TEMPORARIA = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

const TAMANHO = 12;

/** Senha da redefinição pelo Administrador. Vale até o primeiro login, quando a pessoa é obrigada a trocá-la. */
export function gerarSenhaTemporaria(): string {
  for (;;) {
    let senha = "";
    for (let i = 0; i < TAMANHO; i++) senha += ALFABETO_SENHA_TEMPORARIA[randomInt(ALFABETO_SENHA_TEMPORARIA.length)];
    if (/[A-Z]/.test(senha) && /[a-z]/.test(senha) && /[0-9]/.test(senha)) return senha;
  }
}
```

`src/server/auth/tokenDaSenha.ts`:

```ts
/**
 * O token da sessão foi emitido antes da última troca de senha? Então não vale mais.
 *
 * `emitidoEm` (segundos) é gravado no token só no login: o `iat` do Auth.js é renovado a cada requisição e não
 * serve para isto. A comparação é em segundos para o token novo de quem acabou de trocar a senha (emitido no
 * mesmo segundo) continuar valendo. Token sem `emitidoEm` é de antes desta versão: só cai se a senha mudou.
 */
export function tokenAnteriorASenha(emitidoEm: number | undefined, senhaAlteradaEm: Date | null): boolean {
  if (!senhaAlteradaEm) return false;
  if (emitidoEm === undefined) return true;
  return Math.floor(senhaAlteradaEm.getTime() / 1000) > emitidoEm;
}
```

(No alfabeto acima o `L` maiúsculo fica; confira que nenhum de `0 O o 1 l I` aparece.)

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/server/auth/senhaTemporaria.test.ts src/server/auth/tokenDaSenha.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/auth/senhaTemporaria.ts src/server/auth/senhaTemporaria.test.ts src/server/auth/tokenDaSenha.ts src/server/auth/tokenDaSenha.test.ts
git commit -m "feat: senha temporária e validade do token pela troca de senha (item 43)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Serviço de senha (trocar e redefinir) com auditoria

**Files:**
- Create: `src/server/services/senha.ts`, `src/server/services/senha.test.ts`
- Modify: `src/lib/auditoria/rotulos.ts`
- Modify: `src/lib/schemas/usuario.ts`

**Interfaces:**
- Consumes: `gerarSenhaTemporaria()` (Task 2); `Usuario.trocarSenha`, `Usuario.senhaAlteradaEm` (Task 1).
- Produces:
  - `MSG_PROPRIA_CONTA`, `MSG_OUTRA_EMPRESA: string`
  - `motivoSemRedefinicao(p: { eVoce: boolean; empresasDaPessoa: readonly string[]; empresasAdministradas: readonly string[] }): string | null`
  - `motivosParaNaoRedefinir(sessao: SessaoAtiva, usuarioIds: readonly string[]): Promise<Record<string, string | null>>`
  - `redefinirSenha(sessao: SessaoAtiva, usuarioId: string): Promise<{ senhaTemporaria: string }>`
  - `trocarPropriaSenha(usuarioId: string, dados: { atual: string; nova: string }): Promise<{ email: string; eraObrigatoria: boolean }>`
  - `trocarSenhaSchema` (Zod: `atual`, `nova`, `confirmacao`)

- [ ] **Step 1: Testes que falham**

`src/server/services/senha.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { prisma } from "@/server/db/client";
import type { SessaoAtiva } from "@/server/auth/sessao";
import { PermissionError } from "@/server/auth/permissions";
import { hashSenha, verificarSenha } from "@/server/auth/senha";
import {
  MSG_OUTRA_EMPRESA,
  MSG_PROPRIA_CONTA,
  motivoSemRedefinicao,
  redefinirSenha,
  trocarPropriaSenha,
} from "./senha";

describe("motivoSemRedefinicao", () => {
  test("a própria conta vai por Minha conta", () => {
    expect(motivoSemRedefinicao({ eVoce: true, empresasDaPessoa: ["a"], empresasAdministradas: ["a"] })).toBe(
      MSG_PROPRIA_CONTA,
    );
  });

  test("só redefine quem está apenas em empresas que você administra", () => {
    expect(motivoSemRedefinicao({ eVoce: false, empresasDaPessoa: ["a"], empresasAdministradas: ["a", "b"] })).toBeNull();
    expect(motivoSemRedefinicao({ eVoce: false, empresasDaPessoa: [], empresasAdministradas: ["a"] })).toBeNull();
    expect(motivoSemRedefinicao({ eVoce: false, empresasDaPessoa: ["a", "c"], empresasAdministradas: ["a"] })).toBe(
      MSG_OUTRA_EMPRESA,
    );
  });
});

describe("serviço de senha", () => {
  const sufixo = Math.random().toString(36).slice(2, 10);
  const SENHA_ANTIGA = "SenhaAntiga123";
  const empresasIds: string[] = [];
  const usuariosIds: string[] = [];
  let empresaA: string;
  let empresaB: string;
  let sessaoAdminA: SessaoAtiva;
  let soA: string;
  let emAeB: string;
  let emAeBInativo: string;
  let soB: string;

  async function novoUsuario(nome: string, vinculos: { empresaId: string; ativo?: boolean }[]) {
    const u = await prisma.usuario.create({
      data: { nome, email: `${nome.toLowerCase()}-${sufixo}@teste.local`, senhaHash: await hashSenha(SENHA_ANTIGA) },
    });
    usuariosIds.push(u.id);
    for (const v of vinculos) {
      await prisma.usuarioEmpresa.create({
        data: { usuarioId: u.id, empresaId: v.empresaId, perfil: "CONSULTA", ativo: v.ativo ?? true },
      });
    }
    return u.id;
  }

  beforeAll(async () => {
    for (const letra of ["A", "B"]) {
      const e = await prisma.empresa.create({
        data: { razaoSocial: `Senha ${letra} Ltda`, nomeFantasia: `Senha ${letra}`, cnpjCpf: `${sufixo}/000${letra}` },
      });
      empresasIds.push(e.id);
    }
    [empresaA, empresaB] = empresasIds;
    const filial = await prisma.filial.create({ data: { nome: "Matriz", cnpjCpf: `${sufixo}/0009-09`, empresaId: empresaA } });

    const admin = await prisma.usuario.create({
      data: { nome: "Admin A", email: `admin-a-${sufixo}@teste.local`, senhaHash: await hashSenha(SENHA_ANTIGA) },
    });
    usuariosIds.push(admin.id);
    await prisma.usuarioEmpresa.create({ data: { usuarioId: admin.id, empresaId: empresaA, perfil: "ADMINISTRADOR" } });
    sessaoAdminA = {
      usuarioId: admin.id,
      nome: admin.nome,
      empresaId: empresaA,
      perfil: "ADMINISTRADOR",
      filialId: filial.id,
      podeAlterarFilial: true,
    };

    soA = await novoUsuario("SoA", [{ empresaId: empresaA }]);
    emAeB = await novoUsuario("EmAeB", [{ empresaId: empresaA }, { empresaId: empresaB }]);
    emAeBInativo = await novoUsuario("EmAeBInativo", [{ empresaId: empresaA }, { empresaId: empresaB, ativo: false }]);
    soB = await novoUsuario("SoB", [{ empresaId: empresaB }]);
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { OR: [{ empresaId: { in: empresasIds } }, { entidadeId: { in: usuariosIds } }] } });
    await prisma.usuarioEmpresa.deleteMany({ where: { empresaId: { in: empresasIds } } });
    await prisma.filial.deleteMany({ where: { empresaId: { in: empresasIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuariosIds } } });
    await prisma.empresa.deleteMany({ where: { id: { in: empresasIds } } });
    await prisma.$disconnect();
  });

  describe("redefinirSenha", () => {
    test("exige a permissão usuario:gerenciar", async () => {
      await expect(redefinirSenha({ ...sessaoAdminA, perfil: "FINANCEIRO" }, soA)).rejects.toThrow(PermissionError);
    });

    test("recusa a própria conta", async () => {
      await expect(redefinirSenha(sessaoAdminA, sessaoAdminA.usuarioId)).rejects.toThrow(MSG_PROPRIA_CONTA);
    });

    test("recusa quem não tem vínculo com a empresa", async () => {
      await expect(redefinirSenha(sessaoAdminA, soB)).rejects.toThrow("Usuário não encontrado");
    });

    test("recusa quem também acessa empresa que você não administra, sem mexer na senha", async () => {
      await expect(redefinirSenha(sessaoAdminA, emAeB)).rejects.toThrow(MSG_OUTRA_EMPRESA);
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeB } });
      expect(await verificarSenha(SENHA_ANTIGA, u.senhaHash)).toBe(true);
      expect(u.trocarSenha).toBe(false);
    });

    test("vínculo inativo em outra empresa não impede", async () => {
      const { senhaTemporaria } = await redefinirSenha(sessaoAdminA, emAeBInativo);
      expect(senhaTemporaria).toHaveLength(12);
    });

    test("grava a senha temporária, marca a troca e audita sem a senha", async () => {
      const antes = new Date();
      const { senhaTemporaria } = await redefinirSenha(sessaoAdminA, soA);
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: soA } });
      expect(await verificarSenha(senhaTemporaria, u.senhaHash)).toBe(true);
      expect(u.trocarSenha).toBe(true);
      expect(u.senhaAlteradaEm!.getTime()).toBeGreaterThanOrEqual(antes.getTime() - 1000);

      const logs = await prisma.auditLog.findMany({ where: { entidadeId: soA, acao: "REDEFINIR_SENHA" } });
      expect(logs.map((l) => l.empresaId)).toEqual([empresaA]);
      expect(logs[0].usuarioId).toBe(sessaoAdminA.usuarioId);
      const gravado = JSON.stringify(logs);
      expect(gravado).not.toContain(senhaTemporaria);
      expect(gravado).not.toContain(u.senhaHash);
    });
  });

  describe("trocarPropriaSenha", () => {
    test("senha atual errada recusa e não grava", async () => {
      await expect(trocarPropriaSenha(emAeB, { atual: "errada123", nova: "NovaSenha456" })).rejects.toThrow(
        "Senha atual incorreta",
      );
      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeB } });
      expect(await verificarSenha(SENHA_ANTIGA, u.senhaHash)).toBe(true);
    });

    test("recusa senha curta e senha igual à atual", async () => {
      await expect(trocarPropriaSenha(emAeB, { atual: SENHA_ANTIGA, nova: "curta" })).rejects.toThrow("8 caracteres");
      await expect(trocarPropriaSenha(emAeB, { atual: SENHA_ANTIGA, nova: SENHA_ANTIGA })).rejects.toThrow(
        "diferente da atual",
      );
    });

    test("grava a nova, tira a troca obrigatória e audita em cada empresa ativa", async () => {
      await prisma.usuario.update({ where: { id: emAeB }, data: { trocarSenha: true } });
      const resultado = await trocarPropriaSenha(emAeB, { atual: SENHA_ANTIGA, nova: "NovaSenha456" });
      expect(resultado).toEqual({ email: `emaeb-${sufixo}@teste.local`, eraObrigatoria: true });

      const u = await prisma.usuario.findUniqueOrThrow({ where: { id: emAeB } });
      expect(await verificarSenha("NovaSenha456", u.senhaHash)).toBe(true);
      expect(u.trocarSenha).toBe(false);
      expect(u.senhaAlteradaEm).not.toBeNull();

      const logs = await prisma.auditLog.findMany({ where: { entidadeId: emAeB, acao: "TROCAR_SENHA" } });
      expect(logs.map((l) => l.empresaId).sort()).toEqual([empresaA, empresaB].sort());
      expect(logs.every((l) => l.usuarioId === emAeB)).toBe(true);
      expect(JSON.stringify(logs)).not.toContain("NovaSenha456");
    });
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/server/services/senha.test.ts`
Expected: FAIL (módulo `./senha` não existe).

- [ ] **Step 3: Schema da troca**

Em `src/lib/schemas/usuario.ts`, no fim:

```ts
export const trocarSenhaSchema = z
  .object({
    atual: z.string().min(1, "Informe a senha atual"),
    nova: z.string().min(8, "A nova senha deve ter ao menos 8 caracteres"),
    confirmacao: z.string(),
  })
  .refine((d) => d.nova === d.confirmacao, { message: "A confirmação não confere com a nova senha", path: ["confirmacao"] })
  .refine((d) => d.nova !== d.atual, { message: "A nova senha deve ser diferente da atual", path: ["nova"] });
```

- [ ] **Step 4: Serviço**

`src/server/services/senha.ts`:

```ts
import { prisma } from "@/server/db/client";
import { requirePermission } from "@/server/auth/permissions";
import { registrarAuditoria } from "@/server/audit/registrar";
import { hashSenha, verificarSenha } from "@/server/auth/senha";
import { gerarSenhaTemporaria } from "@/server/auth/senhaTemporaria";
import type { SessaoAtiva } from "@/server/auth/sessao";

export const MSG_PROPRIA_CONTA = "Para trocar a sua senha, use Minha conta.";
export const MSG_OUTRA_EMPRESA =
  "Este usuário também acessa empresas que você não administra. Ele mesmo deve trocar a senha em Minha conta.";

/**
 * Quem redefine precisa administrar todas as empresas em que a pessoa entra. Sem isto, o Administrador de um
 * cliente vincularia o email de alguém de outro cliente (vincular não pede senha), redefiniria a senha e entraria
 * na outra empresa como essa pessoa. `null` = pode redefinir.
 */
export function motivoSemRedefinicao(p: {
  eVoce: boolean;
  empresasDaPessoa: readonly string[];
  empresasAdministradas: readonly string[];
}): string | null {
  if (p.eVoce) return MSG_PROPRIA_CONTA;
  const administradas = new Set(p.empresasAdministradas);
  return p.empresasDaPessoa.every((id) => administradas.has(id)) ? null : MSG_OUTRA_EMPRESA;
}

/** Vínculos que dão acesso: ativos, em empresa ativa. */
async function vinculosAtivos(usuarioIds: readonly string[]) {
  return prisma.usuarioEmpresa.findMany({
    where: { usuarioId: { in: [...usuarioIds] }, ativo: true, empresa: { ativo: true } },
    select: { usuarioId: true, empresaId: true, perfil: true },
  });
}

export async function motivosParaNaoRedefinir(
  sessao: SessaoAtiva,
  usuarioIds: readonly string[],
): Promise<Record<string, string | null>> {
  requirePermission(sessao.perfil, "usuario:gerenciar");
  const vinculos = await vinculosAtivos([...usuarioIds, sessao.usuarioId]);
  const empresasAdministradas = vinculos
    .filter((v) => v.usuarioId === sessao.usuarioId && v.perfil === "ADMINISTRADOR")
    .map((v) => v.empresaId);
  return Object.fromEntries(
    usuarioIds.map((id) => [
      id,
      motivoSemRedefinicao({
        eVoce: id === sessao.usuarioId,
        empresasDaPessoa: vinculos.filter((v) => v.usuarioId === id).map((v) => v.empresaId),
        empresasAdministradas,
      }),
    ]),
  );
}

/** Gera uma senha temporária para a pessoa, que é obrigada a trocá-la no próximo login. Devolve a senha uma vez. */
export async function redefinirSenha(sessao: SessaoAtiva, usuarioId: string): Promise<{ senhaTemporaria: string }> {
  requirePermission(sessao.perfil, "usuario:gerenciar");

  const vinculoAqui = await prisma.usuarioEmpresa.findUnique({
    where: { usuarioId_empresaId: { usuarioId, empresaId: sessao.empresaId } },
    include: { usuario: { select: { email: true } } },
  });
  if (!vinculoAqui) throw new Error("Usuário não encontrado");

  const motivo = (await motivosParaNaoRedefinir(sessao, [usuarioId]))[usuarioId];
  if (motivo) throw new Error(motivo);

  const senhaTemporaria = gerarSenhaTemporaria();
  // O bcrypt fica fora da transação para não segurá-la.
  const senhaHash = await hashSenha(senhaTemporaria);
  const empresas = (await vinculosAtivos([usuarioId])).map((v) => v.empresaId);
  const empresasDaAuditoria = [...new Set([...empresas, sessao.empresaId])];

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { senhaHash, trocarSenha: true, senhaAlteradaEm: new Date() },
    });
    for (const empresaId of empresasDaAuditoria) {
      await registrarAuditoria(
        {
          empresaId,
          filialId: null,
          usuarioId: sessao.usuarioId,
          entidade: "Usuario",
          entidadeId: usuarioId,
          acao: "REDEFINIR_SENHA",
          anterior: null,
          novo: { email: vinculoAqui.usuario.email, trocarSenha: true },
        },
        tx,
      );
    }
  });

  return { senhaTemporaria };
}

/** A pessoa troca a própria senha. As outras sessões dela caem (ver `tokenAnteriorASenha`). */
export async function trocarPropriaSenha(
  usuarioId: string,
  dados: { atual: string; nova: string },
): Promise<{ email: string; eraObrigatoria: boolean }> {
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId } });
  if (!(await verificarSenha(dados.atual, usuario.senhaHash))) throw new Error("Senha atual incorreta");
  // O schema da tela já confere; repetido aqui para quem chamar o serviço por outro caminho.
  if (dados.nova.length < 8) throw new Error("A nova senha deve ter ao menos 8 caracteres");
  if (dados.nova === dados.atual) throw new Error("A nova senha deve ser diferente da atual");

  const senhaHash = await hashSenha(dados.nova);
  const empresas = (await vinculosAtivos([usuarioId])).map((v) => v.empresaId);

  await prisma.$transaction(async (tx) => {
    await tx.usuario.update({
      where: { id: usuarioId },
      data: { senhaHash, trocarSenha: false, senhaAlteradaEm: new Date() },
    });
    for (const empresaId of empresas.length > 0 ? empresas : [null]) {
      await registrarAuditoria(
        {
          empresaId,
          filialId: null,
          usuarioId,
          entidade: "Usuario",
          entidadeId: usuarioId,
          acao: "TROCAR_SENHA",
          anterior: null,
          novo: { email: usuario.email, trocarSenha: false },
        },
        tx,
      );
    }
  });

  return { email: usuario.email, eraObrigatoria: usuario.trocarSenha };
}
```

- [ ] **Step 5: Rótulos da auditoria**

Em `src/lib/auditoria/rotulos.ts`:
- em `ROTULOS_ENTIDADE_AUDITORIA`, antes de `UsuarioEmpresa: "Usuário",`: `Usuario: "Login do usuário",`
- em `ROTULOS_ACAO_AUDITORIA`, em ordem alfabética: `REDEFINIR_SENHA: "Redefinir senha",` (antes de `REJEITAR`)
  e `TROCAR_SENHA: "Trocar senha",` (depois de `TRANSFERIR`).

- [ ] **Step 6: Rodar e ver passar**

Run: `npx vitest run src/server/services/senha.test.ts src/lib/auditoria/rotulos.test.ts`
Expected: PASS (o teste de rótulos confere que todo código gravado tem rótulo).

- [ ] **Step 7: Commit**

```bash
git add src/server/services/senha.ts src/server/services/senha.test.ts src/lib/schemas/usuario.ts src/lib/auditoria/rotulos.ts
git commit -m "feat: serviço de troca e redefinição de senha (item 43)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Sessão cai com a troca e leva à troca obrigatória

**Files:**
- Modify: `src/server/auth/config.ts`
- Modify: `src/server/auth/types.d.ts`
- Modify: `src/server/auth/sessao.ts`

**Interfaces:**
- Consumes: `tokenAnteriorASenha` (Task 2).
- Produces:
  - `session.user.trocarSenha: boolean`
  - `requireUsuarioAutenticado(opcoes?: { permitirTrocaPendente?: boolean }): Promise<{ id: string; nome: string; email: string; trocarSenha: boolean }>`

Não há teste automatizado de integração do Auth.js no projeto. A regra está coberta pelo teste de
`tokenAnteriorASenha` (Task 2). Esta task é conferida com `tsc` e no navegador (Task 8).

- [ ] **Step 1: Tipos**

`src/server/auth/types.d.ts`:

```ts
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      /** Precisa definir uma senha nova antes de usar o sistema. */
      trocarSenha: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    /** Segundos desde a época, gravado só no login (o `iat` é renovado a cada requisição). */
    emitidoEm?: number;
  }
}
```

- [ ] **Step 2: Callbacks**

Em `src/server/auth/config.ts`, importe `import { tokenAnteriorASenha } from "./tokenDaSenha";` e troque:

```ts
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.emitidoEm = Math.floor(Date.now() / 1000);
      }
      return token;
    },
```

No callback `session`, troque o `if (!usuario || !usuario.ativo)` por:

```ts
      // Senha trocada ou redefinida depois do login: esta sessão (o celular esquecido, a senha que vazou) cai.
      if (!usuario || !usuario.ativo || tokenAnteriorASenha(token.emitidoEm, usuario.senhaAlteradaEm)) {
        session.user = undefined as unknown as typeof session.user;
        return session;
      }
```

e, depois de `session.user.email = usuario.email;`:

```ts
      session.user.trocarSenha = usuario.trocarSenha;
```

- [ ] **Step 3: Redirecionamento**

Em `src/server/auth/sessao.ts`, troque `requireUsuarioAutenticado`:

```ts
/**
 * Exige login. Com a troca de senha pendente (usuário novo ou senha redefinida), manda para Minha conta: como as
 * páginas e as actions passam por aqui (ou por `requireSessaoAtiva`), nada mais abre até a troca.
 * `permitirTrocaPendente` é só para a própria Minha conta.
 */
export async function requireUsuarioAutenticado(opcoes: { permitirTrocaPendente?: boolean } = {}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }
  if (session.user.trocarSenha && !opcoes.permitirTrocaPendente) {
    redirect("/minha-conta");
  }
  return {
    id: session.user.id,
    nome: session.user.name ?? session.user.email ?? "",
    email: session.user.email ?? "",
    trocarSenha: session.user.trocarSenha,
  };
}
```

- [ ] **Step 4: Conferir tipos e testes de auth**

Run: `npx tsc --noEmit` e `npx vitest run src/server/auth`
Expected: sem erros (a rota `/minha-conta` ainda não existe, mas `redirect` recebe string). PASS.

- [ ] **Step 5: Commit**

```bash
git add src/server/auth/config.ts src/server/auth/types.d.ts src/server/auth/sessao.ts
git commit -m "feat: troca de senha derruba as outras sessões e prende na troca obrigatória (item 43)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Página Minha conta

**Files:**
- Create: `src/app/minha-conta/page.tsx`
- Create: `src/app/minha-conta/trocar-senha-form.tsx`
- Create: `src/app/minha-conta/actions.ts`
- Modify: `src/app/(dashboard)/layout.tsx` (botões do cabeçalho, perto da linha 77)

**Interfaces:**
- Consumes: `requireUsuarioAutenticado({ permitirTrocaPendente: true })` (Task 4), `trocarPropriaSenha` e
  `trocarSenhaSchema` (Task 3), `sair` de `src/app/(dashboard)/actions.ts`, `signIn` de `@/server/auth/config`,
  `useFormularioDaAcao` de `@/components/use-formulario-da-acao`.
- Produces: `trocarSenhaAction(anterior: TrocarSenhaState, dados: FormData): Promise<TrocarSenhaState>`,
  `TrocarSenhaState = { erro?: string; sucesso?: boolean }`.

- [ ] **Step 1: Action**

`src/app/minha-conta/actions.ts`:

```ts
"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/server/auth/config";
import { requireUsuarioAutenticado } from "@/server/auth/sessao";
import { trocarSenhaSchema } from "@/lib/schemas/usuario";
import { trocarPropriaSenha } from "@/server/services/senha";

export type TrocarSenhaState = { erro?: string; sucesso?: boolean };

export async function trocarSenhaAction(_anterior: TrocarSenhaState, formData: FormData): Promise<TrocarSenhaState> {
  const usuario = await requireUsuarioAutenticado({ permitirTrocaPendente: true });
  const parsed = trocarSenhaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { erro: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  let resultado: Awaited<ReturnType<typeof trocarPropriaSenha>>;
  try {
    resultado = await trocarPropriaSenha(usuario.id, { atual: parsed.data.atual, nova: parsed.data.nova });
  } catch (erro) {
    return { erro: erro instanceof Error ? erro.message : "Ocorreu um erro inesperado" };
  }

  // A troca derrubou todas as sessões, inclusive esta: um login novo emite o token de quem continua aqui.
  await signIn("credentials", { email: resultado.email, senha: parsed.data.nova, redirect: false });

  if (resultado.eraObrigatoria) {
    redirect("/selecionar-empresa");
  }
  return { sucesso: true };
}
```

- [ ] **Step 2: Formulário**

`src/app/minha-conta/trocar-senha-form.tsx`:

```tsx
"use client";

import { useFormularioDaAcao } from "@/components/use-formulario-da-acao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trocarSenhaAction, type TrocarSenhaState } from "./actions";

const ESTADO_INICIAL: TrocarSenhaState = {};

export function TrocarSenhaForm() {
  const [state, formAction, pendente] = useFormularioDaAcao(trocarSenhaAction, ESTADO_INICIAL);
  return (
    <form onSubmit={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="atual">Senha atual</Label>
        <Input id="atual" name="atual" type="password" autoComplete="current-password" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="nova">Nova senha</Label>
        <Input id="nova" name="nova" type="password" autoComplete="new-password" minLength={8} required />
        <p className="text-xs text-muted-foreground">Pelo menos 8 caracteres.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmacao">Confirme a nova senha</Label>
        <Input id="confirmacao" name="confirmacao" type="password" autoComplete="new-password" required />
      </div>
      {state.erro ? <p className="text-sm text-destructive">{state.erro}</p> : null}
      {state.sucesso ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-400">
          Senha alterada. As outras sessões abertas com a senha antiga foram encerradas.
        </p>
      ) : null}
      <Button type="submit" className="w-full" disabled={pendente}>
        {pendente ? "Salvando..." : "Trocar senha"}
      </Button>
    </form>
  );
}
```

- [ ] **Step 3: Página**

`src/app/minha-conta/page.tsx`:

```tsx
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUsuarioAutenticado } from "@/server/auth/sessao";
import { sair } from "../(dashboard)/actions";
import { TrocarSenhaForm } from "./trocar-senha-form";

export default async function MinhaContaPage() {
  const usuario = await requireUsuarioAutenticado({ permitirTrocaPendente: true });

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Minha conta</CardTitle>
          <CardDescription>
            {usuario.nome} · {usuario.email}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {usuario.trocarSenha ? (
            <p className="rounded-md border border-amber-500 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
              Defina uma senha nova para continuar. A senha que você recebeu só serve para este primeiro acesso.
            </p>
          ) : null}
          <TrocarSenhaForm />
          <div className="flex justify-between border-t pt-4">
            {usuario.trocarSenha ? (
              <span />
            ) : (
              <Button render={<Link href="/" />} nativeButton={false} variant="ghost" size="sm">
                Voltar
              </Button>
            )}
            <form action={sair}>
              <Button type="submit" variant="outline" size="sm">
                Sair
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 4: Link no cabeçalho**

Em `src/app/(dashboard)/layout.tsx`, antes do botão "Trocar empresa", um botão igual:

```tsx
              <Button
                render={<Link href="/minha-conta" />}
                nativeButton={false}
                variant="ghost"
                size="sm"
                className="hidden text-app-header-foreground hover:bg-app-header-foreground/10 hover:text-app-header-foreground sm:inline-flex"
              >
                Minha conta
              </Button>
```

Atualize o comentário acima ("No celular estes dois vão para o rodapé do menu lateral") para "estes três" e
procure o rodapé do menu lateral do celular (`src/app/(dashboard)/sidebar.tsx`, busque `selecionar-filial`):
acrescente lá um link "Minha conta" para `/minha-conta`, no mesmo formato dos links de Trocar empresa e Trocar
filial.

- [ ] **Step 5: Conferir**

Run: `npx tsc --noEmit` e `npx eslint src/app/minha-conta "src/app/(dashboard)/layout.tsx" "src/app/(dashboard)/sidebar.tsx"`
Expected: sem erros.

- [ ] **Step 6: Commit**

```bash
git add src/app/minha-conta "src/app/(dashboard)/layout.tsx" "src/app/(dashboard)/sidebar.tsx"
git commit -m "feat: Minha conta com troca da própria senha (item 43)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Redefinir senha na tela de Usuários

**Files:**
- Create: `src/app/(dashboard)/usuarios/redefinir-senha-dialog.tsx`
- Modify: `src/app/(dashboard)/usuarios/actions.ts`
- Modify: `src/app/(dashboard)/usuarios/page.tsx`

**Interfaces:**
- Consumes: `redefinirSenha`, `motivosParaNaoRedefinir` (Task 3).
- Produces: `redefinirSenhaAction(usuarioId: string): Promise<{ erro?: string; senhaTemporaria?: string }>`;
  componente `RedefinirSenhaDialog({ usuarioId, nome, motivoBloqueio }: { usuarioId: string; nome: string; motivoBloqueio: string | null })`.

- [ ] **Step 1: Action**

No fim de `src/app/(dashboard)/usuarios/actions.ts` (e `import * as senhaService from "@/server/services/senha";`
junto dos outros imports de serviço):

```ts
export type RedefinirSenhaResultado = { erro?: string; senhaTemporaria?: string };

export async function redefinirSenhaAction(usuarioId: string): Promise<RedefinirSenhaResultado> {
  const sessao = await requireSessaoAtiva();
  try {
    return await senhaService.redefinirSenha(sessao, usuarioId);
  } catch (erro) {
    return { erro: mensagemErro(erro) };
  }
}
```

(Não revalida a página: a lista não muda, e revalidar fecharia o diálogo antes de a pessoa copiar a senha.)

- [ ] **Step 2: Diálogo**

`src/app/(dashboard)/usuarios/redefinir-senha-dialog.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { redefinirSenhaAction } from "./actions";

/**
 * Redefinir a senha de outra pessoa: confirma, gera a senha temporária e a mostra uma única vez. Quando a regra não
 * deixa (a pessoa também acessa empresa que você não administra), o diálogo explica o motivo em vez de confirmar.
 */
export function RedefinirSenhaDialog({
  usuarioId,
  nome,
  motivoBloqueio,
}: {
  usuarioId: string;
  nome: string;
  motivoBloqueio: string | null;
}) {
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);
  const [pendente, iniciar] = useTransition();

  function aoAlternarAberto(novoAberto: boolean) {
    setAberto(novoAberto);
    // Fechou: a senha some da memória da tela. Reabrir nunca mostra uma senha antiga.
    if (!novoAberto) {
      setSenha(null);
      setErro(null);
      setCopiada(false);
    }
  }

  function redefinir() {
    iniciar(async () => {
      const resultado = await redefinirSenhaAction(usuarioId);
      if (resultado.senhaTemporaria) setSenha(resultado.senhaTemporaria);
      else setErro(resultado.erro ?? "Ocorreu um erro inesperado");
    });
  }

  async function copiar() {
    if (!senha) return;
    await navigator.clipboard.writeText(senha);
    setCopiada(true);
  }

  return (
    <Dialog open={aberto} onOpenChange={aoAlternarAberto}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Redefinir senha</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Redefinir a senha de {nome}</DialogTitle>
        </DialogHeader>
        {motivoBloqueio ? (
          <p className="text-sm">{motivoBloqueio}</p>
        ) : senha ? (
          <div className="space-y-3 text-sm">
            <div className="space-y-2 rounded-md border border-amber-500 bg-amber-50 p-3 dark:bg-amber-950/30">
              <p className="font-medium">Senha temporária — copie agora, ela não aparece de novo:</p>
              <div className="flex gap-2">
                <Input readOnly value={senha} onFocus={(e) => e.target.select()} className="font-mono" />
                <Button type="button" variant="outline" onClick={copiar}>
                  {copiada ? "Copiada" : "Copiar"}
                </Button>
              </div>
            </div>
            <p className="text-muted-foreground">
              Passe a senha para {nome} por um canal seguro. No próximo acesso, o sistema pede uma senha nova.
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <p>
              A senha atual de {nome} deixa de valer e as sessões abertas são encerradas. O sistema gera uma senha
              temporária, que {nome} troca no próximo acesso.
            </p>
            {erro ? <p className="text-destructive">{erro}</p> : null}
            <div className="flex justify-end">
              <Button type="button" onClick={redefinir} disabled={pendente}>
                {pendente ? "Redefinindo..." : "Redefinir senha"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 3: Na tabela**

Em `src/app/(dashboard)/usuarios/page.tsx`:
- imports: `import { motivosParaNaoRedefinir } from "@/server/services/senha";` e
  `import { RedefinirSenhaDialog } from "./redefinir-senha-dialog";`
- depois de `const vinculos = await listarUsuariosDaEmpresa(sessao.empresaId);`:

```ts
  const motivosSemRedefinicao = await motivosParaNaoRedefinir(
    sessao,
    vinculos.map((vinculo) => vinculo.usuarioId),
  );
```

- na célula de ações, depois de `<ChavesApiDialog ... />`, dentro do mesmo `eVoce ? null : (...)` do
  `BotaoAlternarAtivo` (troque o filho único por um fragmento):

```tsx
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
```

- Atualize o comentário `// A própria linha não tem perfil nem desativar` para
  `// A própria linha não tem perfil, desativar nem redefinir senha (essa vai por Minha conta)`.

- [ ] **Step 4: Conferir**

Run: `npx tsc --noEmit` e `npx eslint "src/app/(dashboard)/usuarios"`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(dashboard)/usuarios"
git commit -m "feat: Administrador redefine a senha em Usuários (item 43)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Ajuda de Usuários

**Files:**
- Modify: `src/ajuda/usuarios/exemplo.ts`, `alvos.ts`, `cenas.tsx`, `roteiros.ts`, `index.ts`, `roteiros.test.ts`

**Interfaces:**
- Consumes: `ALFABETO_SENHA_TEMPORARIA` (Task 2) só no teste.
- Produces: roteiro `redefinir-senha`, cena `redefinir`, `SENHA_TEMPORARIA_MARIA`.

- [ ] **Step 1: Testes que falham**

Em `src/ajuda/usuarios/roteiros.test.ts`:
- troque a lista esperada por
  `["cadastrar-usuario", "usuario-existente", "perfil-acesso", "chaves-api", "redefinir-senha"]` e o título do
  teste para "são os 5 roteiros, encadeados";
- acrescente `SENHA_TEMPORARIA_MARIA` ao import de `./exemplo` e
  `import { ALFABETO_SENHA_TEMPORARIA } from "@/server/auth/senhaTemporaria";`;
- no `describe("o exemplo bate com o sistema")`:

```ts
  test("a senha temporária do exemplo tem o formato que o sistema gera", () => {
    expect(SENHA_TEMPORARIA_MARIA).toHaveLength(12);
    for (const c of SENHA_TEMPORARIA_MARIA) expect(ALFABETO_SENHA_TEMPORARIA).toContain(c);
  });
```

Run: `npx vitest run src/ajuda/usuarios/roteiros.test.ts`
Expected: FAIL.

- [ ] **Step 2: Exemplo e alvos**

`exemplo.ts`, depois de `SENHA_JOANA`:

```ts
/** A Maria esqueceu a senha: o Administrador redefine. Formato real: 12 caracteres sem 0/O/o, 1/l/I. */
export const SENHA_TEMPORARIA_MARIA = "Kp7mWx4qRt9z";
```

`alvos.ts`: em `lista`, acrescente `"lista.redefinir-maria"`; nova chave
`redefinir: ["redefinir.confirmar", "redefinir.senha", "redefinir.copiar"]`. No comentário do topo, acrescente:
`` `redefinir.senha` = "sim" depois de redefinir. ``

- [ ] **Step 3: Cenas**

Em `cenas.tsx`:
- comentário do topo: acrescente `redefinir-senha-dialog.tsx` à lista de arquivos espelhados;
- importe `SENHA_TEMPORARIA_MARIA` de `./exemplo`;
- em `CenaLista`, no lugar do botão Desativar/Reativar (dentro do `eVoce ? null : (...)`), um fragmento com o
  botão novo antes:

```tsx
                      {eVoce ? null : (
                        <>
                          <BotaoSimulado
                            alvo={u.chave === "maria" ? "lista.redefinir-maria" : undefined}
                            variant="outline"
                            size="sm"
                          >
                            Redefinir senha
                          </BotaoSimulado>
                          <BotaoSimulado
                            alvo={u.chave === "pedro" ? "lista.desativar-pedro" : undefined}
                            variant="outline"
                            size="sm"
                          >
                            {u.ativo ? "Desativar" : "Reativar"}
                          </BotaoSimulado>
                        </>
                      )}
```

- cena nova, no fim do arquivo:

```tsx
export function CenaRedefinir({ valores }: PropsCena) {
  const redefinida = valores["redefinir.senha"] === "sim";
  return (
    <JanelaSimulada titulo="Redefinir a senha de Maria Souza" className="max-w-lg">
      {redefinida ? (
        <div className="space-y-3 text-sm">
          <Alvo nome="redefinir.senha" className="space-y-2 rounded-md border border-amber-500 bg-amber-50 p-3 dark:bg-amber-950/30">
            <p className="font-medium">Senha temporária — copie agora, ela não aparece de novo:</p>
            <div className="flex gap-2">
              <CampoSimulado valor={SENHA_TEMPORARIA_MARIA} className="flex-1 font-mono" />
              <BotaoSimulado alvo="redefinir.copiar" variant="outline">
                Copiar
              </BotaoSimulado>
            </div>
          </Alvo>
          <p className="text-muted-foreground">
            Passe a senha para Maria Souza por um canal seguro. No próximo acesso, o sistema pede uma senha nova.
          </p>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p>
            A senha atual de Maria Souza deixa de valer e as sessões abertas são encerradas. O sistema gera uma senha
            temporária, que Maria Souza troca no próximo acesso.
          </p>
          <div className="flex justify-end">
            <BotaoSimulado alvo="redefinir.confirmar">Redefinir senha</BotaoSimulado>
          </div>
        </div>
      )}
    </JanelaSimulada>
  );
}
```

`index.ts`: importe `CenaRedefinir` e acrescente `redefinir: CenaRedefinir` em `cenas`; no `resumo`, troque a
última frase por "Aqui também ficam as chaves de API, para sistemas e agentes que usam a API em nome de um
usuário, e a redefinição de senha de quem esqueceu a sua."

- [ ] **Step 4: Roteiros**

Em `roteiros.ts`:
- importe `SENHA_TEMPORARIA_MARIA` de `./exemplo`;
- no passo `form.senha` de `cadastrar-usuario`, troque a `dica` por:
  `"No primeiro acesso, o sistema pede que a Joana defina a senha dela. Depois disso, você não sabe mais a senha em uso."`
- no `eDepois` de `chaves-api`, acrescente `proximoRoteiro: "redefinir-senha",`;
- no fim do array:

```ts
  roteiro({
    id: "redefinir-senha",
    titulo: "Redefinir a senha de quem esqueceu",
    quandoUsar: "Quando alguém esqueceu a senha ou a senha vazou e a pessoa não consegue trocá-la sozinha.",
    quemPode:
      QUEM_PODE +
      " E só para quem acessa apenas empresas que você administra; a sua própria senha você troca em Minha conta.",
    passos: [
      {
        cena: "lista",
        alvo: "lista.redefinir-maria",
        instrucao: "Na linha da pessoa, clique em “Redefinir senha”",
        explicacao: "No exemplo, a Maria Souza esqueceu a senha e ligou pedindo ajuda.",
      },
      {
        cena: "redefinir",
        alvo: "redefinir.confirmar",
        instrucao: "Confirme em “Redefinir senha”",
        explicacao:
          "A senha antiga deixa de valer na hora, e qualquer sessão aberta da Maria (num computador esquecido, por " +
          "exemplo) é encerrada.",
        preenche: { "redefinir.senha": "sim" },
      },
      {
        cena: "redefinir",
        alvo: "redefinir.senha",
        instrucao: "Veja a senha temporária",
        explicacao: `O sistema gera a senha (${SENHA_TEMPORARIA_MARIA} no exemplo). Ninguém a escolhe, e ela não fica salva em lugar nenhum.`,
      },
      {
        cena: "redefinir",
        alvo: "redefinir.copiar",
        instrucao: "Copie e passe para a pessoa",
        explicacao:
          "Use um canal seguro, de preferência falando com a pessoa. Fechou a janela sem copiar? Redefina de novo.",
      },
    ],
    eDepois: {
      texto:
        "No próximo acesso, a Maria entra com a senha temporária e o sistema pede uma senha nova antes de qualquer " +
        "outra tela. A redefinição fica na Auditoria, sem a senha. Se a pessoa também acessa uma empresa que você " +
        "não administra (como uma contadora que atende outros clientes), o botão explica que ela mesma deve trocar " +
        "a senha em Minha conta.",
    },
  }),
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run src/ajuda`
Expected: PASS (inclui o teste de que todo alvo aparece na cena e os testes gerais da ajuda).

- [ ] **Step 6: Commit**

```bash
git add src/ajuda/usuarios
git commit -m "docs: ajuda de Usuários com a redefinição de senha (item 43)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Backlog, suíte completa e conferência no navegador

**Files:**
- Modify: `docs/backlog.md` (item 43, perto da linha 522; item 67 novo no fim da seção, antes de
  `## Gestão — lacunas achadas ao escrever a ajuda contextual`)
- Modify: `docs/superpowers/specs/2026-11-28-troca-de-senha-design.md` (Status)

- [ ] **Step 1: Backlog**

Logo abaixo do título `### 43. Não há troca nem redefinição de senha`, antes de `- **Problema:**`:

```markdown
- **Feito (2026-11-28)** (spec e plano `2026-11-28-troca-de-senha*`): "Minha conta" troca a própria senha
  pedindo a atual; Usuários tem "Redefinir senha" com senha temporária gerada e mostrada uma vez; usuário novo e
  senha redefinida exigem troca no próximo login (`trocarSenha`); trocar ou redefinir derruba as outras sessões
  (`senhaAlteradaEm` × `emitidoEm` do token). Só redefine quem administra todas as empresas ativas da pessoa.
  Auditoria `TROCAR_SENHA`/`REDEFINIR_SENHA` sem a senha. "Esqueci minha senha" foi para o item 67. Histórico.
```

Antes de `## Gestão — lacunas achadas ao escrever a ajuda contextual`:

```markdown
### 67. Não há "Esqueci minha senha"

- **Problema:** quem esquece a senha depende do Administrador (item 43). Se o único Administrador esquecer a
  dele, ou a pessoa acessar empresas de clientes diferentes (a redefinição é recusada), não há saída pela tela.
- **Onde:** tela de login; o sistema não envia email hoje.
- **Caminho:** escolher um provedor de email, token de uso único com validade curta (guardar só o hash),
  tela de nova senha que reaproveita `trocarPropriaSenha` sem a senha atual, resposta igual para email existente
  ou não, e limite de pedidos. Registrar na auditoria.
- **Impacto:** operação (sem acesso até alguém mexer no banco) nos casos acima.
```

Na spec, troque `Status: aprovada para plano` por `Status: implementada (2026-11-28)`.

- [ ] **Step 2: Suíte completa**

Run: `npx vitest run`, `npx tsc --noEmit`, `npm run lint`
Expected: tudo passa. Falha que não é desta branch: anote e confira com `git stash` se já falhava em
`origin/staging`.

- [ ] **Step 3: Conferência no navegador**

Suba `npm run dev` (se a porta 3000 estiver presa, mate o processo `next` antigo). Login local:
`admin@nx-control-erp.local` / `TrocarSenha123!`, Empresa Demonstração. Confira:

1. Cabeçalho tem "Minha conta"; trocar a senha do admin com a atual errada mostra "Senha atual incorreta" sem
   apagar os campos; com a certa, mostra "Senha alterada" e a pessoa segue logada. **Volte a senha para
   `TrocarSenha123!`** em seguida (o seed e as notas dependem dela).
2. Usuários → Novo usuário (email `teste-senha@teste.local`, senha `Inicial123`, perfil Consulta, acesso à
   Matriz). Em outra janela anônima, entrar com ele cai em Minha conta com o aviso âmbar e sem "Voltar"; abrir
   `/` manda de volta para Minha conta; trocar a senha leva a Selecionar empresa.
3. Com a janela anônima logada, redefinir a senha dele na tela de Usuários: aparece a senha temporária com
   Copiar. Na janela anônima, recarregar manda para o login. Entrar com a temporária cai em Minha conta.
4. Na linha do próprio admin não há "Redefinir senha".
5. Auditoria mostra "Login do usuário" com "Trocar senha" e "Redefinir senha", sem senha nos valores.
6. Para ver a recusa: vincular o usuário de teste a outra empresa em que o admin não é Administrador (SQL no
   banco de dev) e abrir "Redefinir senha": o diálogo mostra a mensagem de outra empresa.

Ao terminar, apague o usuário de teste, os vínculos e a auditoria dele no banco de dev, e a pasta
`.playwright-mcp/` se o Playwright foi usado.

- [ ] **Step 4: Commit**

```bash
git add docs/backlog.md docs/superpowers/specs/2026-11-28-troca-de-senha-design.md
git commit -m "docs: item 43 feito e item 67 (esqueci minha senha) no backlog

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 5: Lembrar o usuário**

Na entrega, lembrar que o manual (fora do repositório), seção 8.3, precisa ser atualizado à mão, e que depois do
deploy os usuários que já existem não são obrigados a trocar a senha.
