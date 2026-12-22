import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Download, LogOut } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/actions/auth";
import { getContext } from "@/lib/auth";
import { formatDateLong } from "@/lib/format";

export const metadata: Metadata = { title: "ご利用期間の終了" };

/** お試し期限切れ・停止中・解約の企業の人に見せる画面（オーナーは全データを書き出せる） */
export default async function StoppedPage() {
  const ctx = await getContext();
  if (!ctx) redirect("/login");
  if (ctx.usable) redirect("/dashboard");
  const reason = ctx.planStatus === "trial"
    ? `お試し期間は${ctx.trialEndsAt ? ` ${formatDateLong(ctx.trialEndsAt, ctx.location.timezone)} に` : ""}終了しました。`
    : ctx.planStatus === "cancelled" ? "ご解約により、ご利用を終了しました。" : "ただいまご利用を停止しています。";
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <h1 className="text-lg font-bold">{ctx.location.organizationName}</h1>
          <p className="text-keep mt-3 text-sm">{reason}</p>
          <p className="text-keep mt-2 text-sm text-muted-foreground">
            管理画面と、お客様の予約ページの受付を止めています。登録されたデータは消えていません。続けてご利用になる場合は、提供元までご連絡ください。
          </p>
          <div className="mt-5 grid gap-2">
            {ctx.role === "owner" && (
              <Button asChild>
                <a href="/api/export" download><Download aria-hidden />全データを書き出す（ZIP）</a>
              </Button>
            )}
            <form action={logout}>
              <Button type="submit" variant="outline" className="w-full"><LogOut aria-hidden />ログアウト</Button>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
