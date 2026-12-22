import "server-only";
/**
 * 運営者（Nexunoa）の画面 /operator のログイン。
 * パスワードは環境変数 OPERATOR_PASSWORD（16文字以上）。未設定なら運営者の画面は使えない。
 * Cookie はランダムな値で、DB（app_private.operator_sessions）にはその SHA-256 と期限だけを保存する。
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OPERATOR_COOKIE, SESSION_TOKEN_PATTERN } from "@/lib/auth/cookies";
import { hashToken, newToken } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";

const TTL_MS = 12 * 3600_000;

export function operatorEnabled(): boolean {
  return serverEnv.operatorPassword !== "";
}

export function operatorPasswordMatches(given: string): boolean {
  const expected = serverEnv.operatorPassword;
  if (!expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function startOperatorSession(): Promise<void> {
  const token = newToken();
  const expiresAt = new Date(Date.now() + TTL_MS);
  await db()`insert into app_private.operator_sessions (token_hash, expires_at) values (${hashToken(token)}, ${expiresAt})`;
  (await cookies()).set(OPERATOR_COOKIE, token, {
    httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt,
  });
}

export async function isOperator(): Promise<boolean> {
  if (!operatorEnabled()) return false;
  const token = (await cookies()).get(OPERATOR_COOKIE)?.value;
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return false;
  const rows = await db()`select 1 from app_private.operator_sessions where token_hash = ${hashToken(token)} and expires_at > now()`;
  return rows.length > 0;
}

export class OperatorAuthError extends Error {}

/** 運営者の処理の前に呼ぶ（ログインしていなければ例外） */
export async function assertOperator(): Promise<void> {
  if (!(await isOperator())) throw new OperatorAuthError("運営者としてログインしてください");
}

/** 運営者の画面用（ログインしていなければログイン欄へ） */
export async function requireOperator(): Promise<void> {
  if (!(await isOperator())) redirect("/operator");
}

export async function endOperatorSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(OPERATOR_COOKIE)?.value;
  if (token && SESSION_TOKEN_PATTERN.test(token)) await db()`delete from app_private.operator_sessions where token_hash = ${hashToken(token)}`;
  store.delete(OPERATOR_COOKIE);
}
