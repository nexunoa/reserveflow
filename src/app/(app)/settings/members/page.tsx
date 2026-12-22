import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { InviteMemberForm, MemberActions } from "@/components/accounts/members";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requirePermission } from "@/lib/auth";
import { ROLE_LABELS, type MemberRole } from "@/lib/auth/roles";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "メンバー（ログイン）" };

export default async function MembersPage() {
  const ctx = await requirePermission("staff.manage");
  const sql = db();
  const [members, staff] = await Promise.all([
    sql<{ id: string; display_name: string; email: string | null; role: MemberRole; is_active: boolean; has_password: boolean; staff_names: string | null }[]>`
      select m.id, m.display_name, u.email, m.role, m.is_active, (u.encrypted_password is not null) has_password,
             (select string_agg(s.name, '・' order by s.name) from public.staff s where s.member_id = m.id) staff_names
        from public.organization_members m join auth.users u on u.id = m.user_id
       where m.organization_id = ${ctx.organizationId}
       order by m.is_active desc, case m.role when 'owner' then 0 when 'manager' then 1 else 2 end, m.created_at`,
    sql<{ id: string; name: string }[]>`
      select id, name from public.staff
       where organization_id = ${ctx.organizationId} and location_id = ${ctx.location.id} and member_id is null and is_active
       order by sort_order, name`,
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="メンバー（ログイン）"
        breadcrumbs={[{ label: "店舗設定", href: "/settings" }]}
        description="管理画面にログインできる人を招待・停止します。マネージャーは予約と顧客を管理でき、スタッフは自分の担当の予約だけを見られます。"
      />
      <Card>
        <CardHeader>
          <CardTitle>メンバーを招待する</CardTitle>
          <CardDescription>パスワード設定リンクを発行します。リンクを本人に送ると、本人がパスワードを決めてログインできるようになります。</CardDescription>
        </CardHeader>
        <CardContent>
          {ctx.isDemo ? (
            <p className="text-sm text-muted-foreground">デモでは招待できません（実際のメールアドレスを登録しないため）。</p>
          ) : (
            <InviteMemberForm staff={staff} />
          )}
        </CardContent>
      </Card>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名前</TableHead>
              <TableHead>メールアドレス</TableHead>
              <TableHead>役割</TableHead>
              <TableHead>担当者</TableHead>
              <TableHead>状態</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => (
              <TableRow key={m.id} className={m.is_active ? undefined : "opacity-60"}>
                <TableCell className="font-medium">{m.display_name}</TableCell>
                <TableCell className="break-all">{m.email ?? "—"}</TableCell>
                <TableCell>{ROLE_LABELS[m.role]}</TableCell>
                <TableCell>{m.staff_names ?? "—"}</TableCell>
                <TableCell>
                  {!m.is_active ? <Badge variant="neutral">停止中</Badge>
                    : m.has_password ? <Badge variant="success">利用中</Badge>
                    : <Badge variant="warning">パスワード未設定</Badge>}
                </TableCell>
                <TableCell className="text-right">
                  {!ctx.isDemo && m.id !== ctx.memberId && <MemberActions memberId={m.id} name={m.display_name} active={m.is_active} />}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
