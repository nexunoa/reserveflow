"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AccountError, createCustomer as createCustomerRecord, issueSetupLink } from "@/lib/accounts";
import { clientIp, recordHit, underLimit } from "@/lib/auth/rate-limit";
import { db } from "@/lib/db";
import {
  assertOperator, endOperatorSession, OperatorAuthError, operatorEnabled, operatorPasswordMatches, startOperatorSession,
} from "@/lib/operator/session";
import { newCustomerSchema, PLAN_STATUSES } from "@/lib/validation/accounts";
import { runAction, UserFacingError, type ActionResult } from "./result";

/** 運営者の処理の共通部分（ログインの確認と、想定したエラーを文にする） */
function operatorAction<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  return runAction(async () => {
    try {
      await assertOperator();
      return await fn();
    } catch (error) {
      if (error instanceof AccountError || error instanceof OperatorAuthError) throw new UserFacingError(error.message);
      throw error;
    }
  }, message);
}

export async function operatorLogin(password: string): Promise<ActionResult> {
  const result = await runAction(async () => {
    if (!operatorEnabled()) throw new UserFacingError("運営者の画面は設定されていません（OPERATOR_PASSWORD）");
    const bucket = `operator:${await clientIp()}`;
    if (!(await underLimit(bucket, 5, 15 * 60))) throw new UserFacingError("失敗が続いたため、しばらく時間をおいてからお試しください。");
    if (typeof password !== "string" || !operatorPasswordMatches(password)) {
      await recordHit(bucket);
      throw new UserFacingError("パスワードが正しくありません");
    }
    await startOperatorSession();
    return undefined;
  });
  if (result.ok) redirect("/operator");
  return result;
}

export async function operatorLogout(): Promise<void> {
  await endOperatorSession();
  redirect("/operator");
}

/** お客さまの企業を作る（お試しで始まる）。返すのはオーナーのパスワード設定リンク */
export async function createCustomer(input: unknown): Promise<ActionResult<{ setupUrl: string }>> {
  return operatorAction(async () => {
    const v = newCustomerSchema.parse(input);
    const { setupUrl } = await createCustomerRecord(db(), v);
    revalidatePath("/operator");
    return { setupUrl };
  });
}

/** 契約の状態を変える。お試しの延長は days を付ける（今日か今の期限の遅いほうから数える） */
export async function updatePlan(organizationId: string, status: string, days?: number): Promise<ActionResult> {
  return operatorAction(async () => {
    if (!(PLAN_STATUSES as readonly string[]).includes(status)) throw new UserFacingError("状態が正しくありません");
    if (status === "trial" && !(Number.isInteger(days) && days! >= 1 && days! <= 90)) throw new UserFacingError("延長する日数は1〜90日です");
    const rows = await db()`
      update public.organizations
         set plan_status = ${status},
             trial_ends_at = case when ${status}::text = 'trial'
               then greatest(now(), coalesce(trial_ends_at, now())) + make_interval(days => ${days ?? 0}) else trial_ends_at end
       where id = ${organizationId} and not is_demo and not is_showcase
       returning 1`;
    if (rows.length === 0) throw new UserFacingError("企業が見つかりません");
    revalidatePath("/operator");
    return undefined;
  }, "更新しました");
}

/** オーナーのパスワード設定リンクを発行し直す（リンクの期限切れ・パスワードを忘れたとき） */
export async function reissueOwnerLink(organizationId: string): Promise<ActionResult<{ setupUrl: string }>> {
  return operatorAction(async () => {
    const sql = db();
    const [owner] = await sql<{ user_id: string }[]>`
      select m.user_id from public.organization_members m join public.organizations o on o.id = m.organization_id
       where m.organization_id = ${organizationId} and m.role = 'owner' and m.is_active and not o.is_demo
       order by m.created_at limit 1`;
    if (!owner) throw new UserFacingError("オーナーが見つかりません");
    const setupUrl = await sql.begin((tx) => issueSetupLink(tx, owner.user_id, "reset"));
    return { setupUrl };
  });
}

export async function updateOperatorNote(organizationId: string, note: string): Promise<ActionResult> {
  return operatorAction(async () => {
    if (typeof note !== "string" || note.length > 1000) throw new UserFacingError("メモは1000文字までです");
    await db()`update public.organizations set operator_note = ${note} where id = ${organizationId} and not is_demo`;
    revalidatePath("/operator");
    return undefined;
  }, "メモを保存しました");
}
