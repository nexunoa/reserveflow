import "server-only";
/**
 * お客さまのアカウント（有料提供のための追加）。
 *   * 運営者がお客さまの企業・店舗・オーナーを作る（お試しの状態で始まる）
 *   * オーナーがマネージャー・スタッフを招待する
 *   * どちらも、パスワードを本人に決めてもらう「1回限りの設定リンク」を発行する
 *     （パスワードを人に伝えない。リンクの値は DB に SHA-256 だけを保存し、使ったら・期限が来たら無効）
 * パスワードは Supabase Auth と同じ bcrypt 形式で auth.users に保存するので、AUTH_PROVIDER がどちらでも同じ利用者データを使える。
 */
import type { Sql, TransactionSql } from "postgres";
import { hashToken, newToken } from "@/lib/auth/session";
import type { MemberRole } from "@/lib/auth/roles";
import { serverEnv } from "@/lib/env";

type Db = Sql | TransactionSql;

export const SETUP_LINK_DAYS = 7;

export class AccountError extends Error {}

export function setupUrl(token: string): string {
  return `${serverEnv.appUrl}/setup/${token}`;
}

/** パスワード設定リンクを作る（同じ利用者の未使用のリンクは無効にする） */
export async function issueSetupLink(tx: Db, userId: string, purpose: "invite" | "reset"): Promise<string> {
  const token = newToken();
  await tx`delete from app_private.setup_tokens where user_id = ${userId} and used_at is null`;
  await tx`insert into app_private.setup_tokens (token_hash, user_id, purpose, expires_at)
    values (${hashToken(token)}, ${userId}, ${purpose}, now() + make_interval(days => ${SETUP_LINK_DAYS}))`;
  return setupUrl(token);
}

/** 設定リンクの持ち主（使用済み・期限切れなら null） */
export async function findSetupToken(sql: Db, token: string): Promise<{ userId: string; email: string; purpose: string } | null> {
  const [row] = await sql<{ user_id: string; email: string; purpose: string }[]>`
    select t.user_id, u.email, t.purpose from app_private.setup_tokens t join auth.users u on u.id = t.user_id
     where t.token_hash = ${hashToken(token)} and t.used_at is null and t.expires_at > now()`;
  return row ? { userId: row.user_id, email: row.email, purpose: row.purpose } : null;
}

/** 設定リンクでパスワードを決める（リンクは使用済みにし、その利用者のほかのログインは切る） */
export async function redeemSetupToken(sql: Sql, token: string, password: string): Promise<string> {
  return sql.begin(async (tx) => {
    const [row] = await tx<{ user_id: string }[]>`
      update app_private.setup_tokens set used_at = now()
       where token_hash = ${hashToken(token)} and used_at is null and expires_at > now()
       returning user_id`;
    if (!row) throw new AccountError("このリンクは使用済みか、期限が切れています。発行した人に、もう一度リンクを発行してもらってください。");
    await setPassword(tx, row.user_id, password);
    await tx`delete from app_private.sessions where user_id = ${row.user_id}`;
    return row.user_id;
  });
}

export async function setPassword(tx: Db, userId: string, password: string): Promise<void> {
  await tx`update auth.users
      set encrypted_password = extensions.crypt(${password}, extensions.gen_salt('bf', 10)),
          email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
    where id = ${userId} and not is_anonymous`;
}

/** 今のパスワードを確かめる */
export async function checkPassword(sql: Db, userId: string, password: string): Promise<boolean> {
  const rows = await sql`select 1 from auth.users
    where id = ${userId} and encrypted_password is not null and encrypted_password = extensions.crypt(${password}, encrypted_password)`;
  return rows.length > 0;
}

/** メールアドレスの利用者を探し、無ければ作る（パスワードは未設定。設定リンクで本人が決める） */
async function findOrCreateUser(tx: Db, email: string): Promise<string> {
  const normalized = email.trim().toLowerCase();
  const [existing] = await tx<{ id: string; is_anonymous: boolean }[]>`
    select id, is_anonymous from auth.users where lower(email) = ${normalized} order by created_at limit 1`;
  if (existing) return existing.id;
  // Supabase の auth.users は id に既定値がないので、ここで作る
  const [row] = await tx<{ id: string }[]>`
    insert into auth.users (id, aud, role, email, is_anonymous, raw_app_meta_data, raw_user_meta_data)
    values (gen_random_uuid(), 'authenticated', 'authenticated', ${normalized}, false,
            '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb)
    returning id`;
  return row.id;
}

export type NewCustomer = {
  organizationName: string;
  locationName: string;
  slug: string;
  industry: string;
  ownerName: string;
  ownerEmail: string;
  trialDays: number;
};

/**
 * お客さまの企業を作る（運営者の画面から）。
 * 企業（お試し）・店舗・予約受付の設定（既定値）・営業時間（月〜土 10:00〜19:00。店舗設定で変更できる）・オーナーを作り、
 * オーナーのパスワード設定リンクを返す。
 */
export async function createCustomer(sql: Sql, input: NewCustomer): Promise<{ organizationId: string; setupUrl: string }> {
  return sql.begin(async (tx) => {
    const [taken] = await tx`select 1 from public.locations where slug = ${input.slug}`;
    if (taken) throw new AccountError("この予約ページの URL（英数字の名前）はすでに使われています。別の名前にしてください。");
    const [org] = await tx<{ id: string }[]>`
      insert into public.organizations (name, plan_status, trial_ends_at, contact_email)
      values (${input.organizationName}, 'trial', now() + make_interval(days => ${input.trialDays}), ${input.ownerEmail.toLowerCase()})
      returning id`;
    const [loc] = await tx<{ id: string }[]>`
      insert into public.locations (organization_id, name, slug, industry, email)
      values (${org.id}, ${input.locationName}, ${input.slug}, ${input.industry}, ${input.ownerEmail.toLowerCase()})
      returning id`;
    await tx`insert into public.tenant_settings (location_id, organization_id) values (${loc.id}, ${org.id})`;
    for (const weekday of [1, 2, 3, 4, 5, 6]) {
      await tx`insert into public.business_hours (organization_id, location_id, weekday, opens_at, closes_at)
        values (${org.id}, ${loc.id}, ${weekday}, '10:00', '19:00')`;
    }
    const userId = await findOrCreateUser(tx, input.ownerEmail);
    await tx`insert into public.organization_members (organization_id, user_id, role, display_name)
      values (${org.id}, ${userId}, 'owner', ${input.ownerName})`;
    const url = await issueSetupLink(tx, userId, "invite");
    return { organizationId: org.id, setupUrl: url };
  });
}

/**
 * メンバーを招待する（オーナーの操作。権限の確認は呼ぶ側で済ませる）。
 * スタッフ（担当者）を指定すると、そのスタッフの「自分の予約」をこのログインで見られるようにする。
 */
export async function inviteMember(
  sql: Sql,
  input: { organizationId: string; email: string; displayName: string; role: MemberRole; staffId?: string | null },
): Promise<string> {
  return sql.begin(async (tx) => {
    const userId = await findOrCreateUser(tx, input.email);
    const [dup] = await tx`select 1 from public.organization_members where organization_id = ${input.organizationId} and user_id = ${userId}`;
    if (dup) throw new AccountError("このメールアドレスの人は、すでにメンバーです。");
    const [member] = await tx<{ id: string }[]>`
      insert into public.organization_members (organization_id, user_id, role, display_name)
      values (${input.organizationId}, ${userId}, ${input.role}, ${input.displayName}) returning id`;
    if (input.staffId) {
      const linked = await tx`update public.staff set member_id = ${member.id}
         where id = ${input.staffId} and organization_id = ${input.organizationId} and member_id is null returning 1`;
      if (linked.length === 0) throw new AccountError("選んだスタッフは、すでに別のログインと結び付いています。");
    }
    const [hasPassword] = await tx`select 1 from auth.users where id = ${userId} and encrypted_password is not null`;
    // すでにパスワードを持つ人（別の企業でも使っている人）は、同じパスワードでログインできるのでリンクは不要
    return hasPassword ? "" : issueSetupLink(tx, userId, "invite");
  });
}
