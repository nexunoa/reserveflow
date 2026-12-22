import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { CustomerActions, NewCustomerForm, OperatorLoginForm } from "@/components/operator/operator-forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { operatorLogout } from "@/lib/actions/operator";
import { db } from "@/lib/db";
import { industryLabel } from "@/lib/domain/industry";
import { serverEnv } from "@/lib/env";
import { formatDateLong } from "@/lib/format";
import { isOperator, operatorEnabled } from "@/lib/operator/session";
import { PLAN_STATUS_LABELS } from "@/lib/validation/accounts";

export const metadata: Metadata = { title: "運営者の画面", robots: { index: false } };
export const dynamic = "force-dynamic";

type Row = {
  id: string; name: string; plan_status: keyof typeof PLAN_STATUS_LABELS; trial_ends_at: Date | null; usable: boolean;
  contact_email: string | null; operator_note: string; created_at: Date; locations: string | null; industry: string | null; slug: string | null;
  owner_email: string | null; owner_has_password: boolean; bookings_30d: number; customers: number; last_login: Date | null;
};

/**
 * 運営者（Nexunoa）の画面。お客さまの企業を作り、お試し・契約・停止を切り替え、全データを書き出す。
 * OPERATOR_PASSWORD が未設定なら存在しない画面として扱う。
 */
export default async function OperatorPage() {
  if (!operatorEnabled()) notFound();
  if (!(await isOperator())) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex justify-center"><Logo /></div>
          <div className="rounded-xl border bg-card p-6 shadow-sm">
            <h1 className="text-lg font-bold">運営者の画面</h1>
            <p className="mt-1 text-sm text-muted-foreground">提供元（運営者）だけが使う画面です。</p>
            <OperatorLoginForm />
          </div>
        </div>
      </main>
    );
  }
  const rows = await db()<Row[]>`
    select o.id, o.name, o.plan_status, o.trial_ends_at, public.organization_usable(o.plan_status, o.trial_ends_at) usable,
           o.contact_email, o.operator_note, o.created_at,
           (select string_agg(l.name, '・' order by l.created_at) from public.locations l where l.organization_id = o.id) locations,
           (select l.industry from public.locations l where l.organization_id = o.id order by l.created_at limit 1) industry,
           (select l.slug from public.locations l where l.organization_id = o.id order by l.created_at limit 1) slug,
           ow.email owner_email, coalesce(ow.has_password, false) owner_has_password,
           (select count(*)::int from public.bookings b where b.organization_id = o.id and b.created_at > now() - interval '30 days') bookings_30d,
           (select count(*)::int from public.customers c where c.organization_id = o.id) customers,
           (select max(s.created_at) from app_private.sessions s join public.organization_members m on m.user_id = s.user_id
             where m.organization_id = o.id) last_login
      from public.organizations o
      left join lateral (
        select u.email, (u.encrypted_password is not null) has_password
          from public.organization_members m join auth.users u on u.id = m.user_id
         where m.organization_id = o.id and m.role = 'owner' and m.is_active order by m.created_at limit 1
      ) ow on true
     where not o.is_demo and not o.is_showcase
     order by o.created_at desc`;
  const tz = "Asia/Tokyo";
  return (
    <div className="min-h-dvh bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3"><Logo /><span className="text-sm text-muted-foreground">運営者の画面</span></div>
        <form action={operatorLogout}><Button variant="outline" size="sm"><LogOut aria-hidden />ログアウト</Button></form>
      </header>
      <main className="mx-auto grid max-w-6xl gap-6 px-4 pb-16 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>お客さまを追加する（お試しで開始）</CardTitle>
            <CardDescription>
              企業・店舗・オーナーを作り、オーナーのパスワード設定リンクを発行します。営業時間は月〜土 10:00〜19:00 で作るので、本人に店舗設定で直してもらってください。
            </CardDescription>
          </CardHeader>
          <CardContent><NewCustomerForm trialDays={serverEnv.trialDays} /></CardContent>
        </Card>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>お客さま</TableHead>
                <TableHead>状態</TableHead>
                <TableHead>利用状況</TableHead>
                <TableHead>操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">まだお客さまはいません</TableCell></TableRow>
              )}
              {rows.map((r) => (
                <TableRow key={r.id} className="align-top">
                  <TableCell className="min-w-56">
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.locations}（{industryLabel(r.industry ?? "other")}）</div>
                    <div className="break-all text-xs text-muted-foreground">{r.owner_email ?? r.contact_email ?? "—"}</div>
                    {r.slug && <div className="break-all text-xs text-muted-foreground tabular">/book/{r.slug}</div>}
                    {r.operator_note && <div className="mt-1 whitespace-pre-wrap text-xs">{r.operator_note}</div>}
                  </TableCell>
                  <TableCell className="min-w-36">
                    <Badge variant={r.usable ? (r.plan_status === "active" ? "success" : "info") : "danger"}>
                      {r.plan_status === "trial" && !r.usable ? "お試し終了" : PLAN_STATUS_LABELS[r.plan_status]}
                    </Badge>
                    {r.plan_status === "trial" && r.trial_ends_at && (
                      <div className="mt-1 text-xs text-muted-foreground">期限 {formatDateLong(r.trial_ends_at, tz)}</div>
                    )}
                    <div className="mt-1 text-xs text-muted-foreground">開始 {formatDateLong(r.created_at, tz)}</div>
                  </TableCell>
                  <TableCell className="min-w-40 text-xs text-muted-foreground">
                    <div>予約（30日）{r.bookings_30d}件</div>
                    <div>顧客 {r.customers}人</div>
                    <div>{r.owner_has_password ? "パスワード設定済み" : "パスワード未設定"}</div>
                    <div>最終ログイン {r.last_login ? formatDateLong(r.last_login, tz) : "—"}</div>
                  </TableCell>
                  <TableCell>
                    <CustomerActions id={r.id} name={r.name} status={r.plan_status} note={r.operator_note} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </main>
    </div>
  );
}
