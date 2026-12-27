"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, checkPassword, createSessionToken } from "@/lib/auth";

export async function login(_prev: { error: string }, form: FormData): Promise<{ error: string }> {
  if (!process.env.ADMIN_PASSWORD) return { error: "O servidor está sem ADMIN_PASSWORD. Defina no arquivo .env e reinicie." };
  if (!checkPassword(String(form.get("password") ?? ""))) {
    await new Promise((r) => setTimeout(r, 600));
    return { error: "Senha incorreta." };
  }
  const token = createSessionToken();
  (await cookies()).set(SESSION_COOKIE, token.value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES,
    maxAge: token.maxAge,
    path: "/",
  });
  redirect("/painel");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
