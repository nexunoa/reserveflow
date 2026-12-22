"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccountError, checkPassword, inviteMember as inviteMemberRecord, issueSetupLink, setPassword, redeemSetupToken } from "@/lib/accounts";
import { authorize } from "@/lib/auth";
import { clientIp, recordHit, underLimit } from "@/lib/auth/rate-limit";
import { endSession, startSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { changePasswordSchema, inviteMemberSchema, setupPasswordSchema } from "@/lib/validation/accounts";
import { runAction, UserFacingError, type ActionResult } from "./result";

function userFacing(error: unknown): never {
  if (error instanceof AccountError) throw new UserFacingError(error.message);
  throw error;
}

/** パスワード設定リンクから、パスワードを決めてログインする */
export async function completeSetup(token: string, input: unknown): Promise<ActionResult> {
  const result = await runAction(async () => {
    const { password } = setupPasswordSchema.parse(input);
    if (!(await underLimit(`setup:${await clientIp()}`, 20, 3600))) {
      throw new UserFacingError("短時間に続けて操作したため、しばらく時間をおいてからお試しください。");
    }
    await recordHit(`setup:${await clientIp()}`);
    const userId = await redeemSetupToken(db(), token, password).catch(userFacing);
    await endSession();
    await startSession(userId);
    return undefined;
  });
  if (result.ok) redirect("/dashboard");
  return result;
}

/** ログイン中の人が自分のパスワードを変える（ほかの端末のログインは切る） */
export async function changePassword(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize(undefined, { allowStopped: true });
    if (ctx.isDemo || ctx.isAnonymous) throw new UserFacingError("デモではパスワードを変更できません");
    const { current, password } = changePasswordSchema.parse(input);
    const bucket = `password:${ctx.userId}`;
    if (!(await underLimit(bucket, 10, 15 * 60))) throw new UserFacingError("失敗が続いたため、しばらく時間をおいてからお試しください。");
    const sql = db();
    if (!(await checkPassword(sql, ctx.userId, current))) {
      await recordHit(bucket);
      throw new UserFacingError("今のパスワードが正しくありません");
    }
    await sql.begin(async (tx) => {
      await setPassword(tx, ctx.userId, password);
      await tx`delete from app_private.sessions where user_id = ${ctx.userId}`;
    });
    await startSession(ctx.userId);
    return undefined;
  }, "パスワードを変更しました");
}

/** オーナーがメンバーを招待する。返すのはパスワード設定リンク（すでにパスワードを持つ人なら空） */
export async function inviteMember(input: unknown): Promise<ActionResult<{ setupUrl: string }>> {
  return runAction(async () => {
    const ctx = await authorize("staff.manage");
    if (ctx.isDemo) throw new UserFacingError("デモではメンバーを招待できません（実際のメールアドレスを登録しないため）");
    const v = inviteMemberSchema.parse(input);
    const url = await inviteMemberRecord(db(), {
      organizationId: ctx.organizationId, email: v.email, displayName: v.displayName, role: v.role, staffId: v.staffId || null,
    }).catch(userFacing);
    revalidatePath("/settings/members");
    return { setupUrl: url };
  });
}

/** メンバーのパスワード設定リンクを発行し直す（パスワードを忘れたとき） */
export async function reissueMemberLink(memberId: string): Promise<ActionResult<{ setupUrl: string }>> {
  return runAction(async () => {
    const ctx = await authorize("staff.manage");
    if (ctx.isDemo) throw new UserFacingError("デモでは使えません");
    const sql = db();
    const [m] = await sql<{ user_id: string }[]>`
      select user_id from public.organization_members where id = ${memberId} and organization_id = ${ctx.organizationId} and is_active`;
    if (!m) throw new UserFacingError("メンバーが見つかりません");
    const url = await sql.begin((tx) => issueSetupLink(tx, m.user_id, "reset"));
    return { setupUrl: url };
  });
}

/** メンバーのログインを止める・再開する（自分自身と、最後のオーナーは止められない） */
export async function setMemberActive(memberId: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("staff.manage");
    if (ctx.isDemo) throw new UserFacingError("デモでは使えません");
    if (memberId === ctx.memberId) throw new UserFacingError("自分自身は止められません");
    const sql = db();
    await sql.begin(async (tx) => {
      const [m] = await tx<{ user_id: string; role: string }[]>`
        update public.organization_members set is_active = ${active}
         where id = ${memberId} and organization_id = ${ctx.organizationId} returning user_id, role`;
      if (!m) throw new UserFacingError("メンバーが見つかりません");
      const [owners] = await tx<{ n: number }[]>`
        select count(*)::int n from public.organization_members where organization_id = ${ctx.organizationId} and role = 'owner' and is_active`;
      if (owners.n === 0) throw new UserFacingError("オーナーが1人もいなくなるため、止められません");
      if (!active) await tx`delete from app_private.sessions where user_id = ${m.user_id}`;
    });
    revalidatePath("/settings/members");
    return undefined;
  }, active ? "ログインを再開しました" : "ログインを止めました");
}

