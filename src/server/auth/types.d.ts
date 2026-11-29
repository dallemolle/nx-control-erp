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
