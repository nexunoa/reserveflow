import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ChangePasswordForm } from "@/components/accounts/change-password-form";
import { Logo } from "@/components/layout/logo";
import { requireContext } from "@/lib/auth";

export const metadata: Metadata = { title: "パスワードの変更" };

/** パスワードの変更（ご利用期間の終了後も開ける） */
export default async function AccountPage() {
  const ctx = await requireContext({ allowStopped: true });
  return (
    <main className="flex min-h-dvh flex-col items-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Logo />
          <Link href={ctx.usable ? "/dashboard" : "/stopped"} className="flex items-center gap-1 text-sm text-brand hover:underline">
            <ChevronLeft className="size-4" aria-hidden />戻る
          </Link>
        </div>
        <h1 className="text-lg font-bold">パスワードの変更</h1>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">{ctx.displayName}（{ctx.location.organizationName}）。変更すると、ほかの端末のログインは切れます。</p>
        {ctx.isDemo ? (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">デモではパスワードを変更できません。</p>
        ) : (
          <ChangePasswordForm />
        )}
      </div>
    </main>
  );
}
