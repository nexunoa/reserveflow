import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { findSetupToken } from "@/lib/accounts";
import { db } from "@/lib/db";
import { SetupForm } from "./setup-form";

export const metadata: Metadata = { title: "パスワードの設定", robots: { index: false } };

export default async function SetupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token) ? await findSetupToken(db(), token) : null;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <h1 className="text-lg font-bold">パスワードの設定</h1>
          {valid ? (
            <>
              <p className="text-keep mt-1 text-sm text-muted-foreground">
                {valid.email} でログインするためのパスワードを決めてください。
              </p>
              <SetupForm token={token} />
            </>
          ) : (
            <p className="text-keep mt-3 text-sm text-muted-foreground">
              このリンクは使用済みか、期限（発行から7日）が切れています。リンクを送った人に、もう一度発行してもらってください。
              パスワードを設定済みの場合は<Link href="/login" className="font-medium text-brand hover:underline">ログイン</Link>してください。
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
