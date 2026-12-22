/**
 * 有料提供のための追加：お客さまの企業の作成（お試し）、パスワード設定リンク、メンバー招待、
 * お試し期限・停止で公開予約と通知を止めること、全データの書き出し。
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Sql } from "postgres";
import {
  AccountError, checkPassword, createCustomer, findSetupToken, inviteMember, issueSetupLink, redeemSetupToken,
} from "../../src/lib/accounts";
import { exportOrganization } from "../../src/lib/export/organization";
import { processNotifications } from "../../src/lib/notifications/process";
import { getPublicLocation } from "../../src/lib/public/booking";
import { as, connect } from "../helpers/db";

let sql: Sql;
let orgId: string;
let ownerId: string;
let ownerLink: string;

const tokenOf = (url: string) => url.split("/setup/")[1];

beforeAll(async () => {
  sql = connect();
  const created = await createCustomer(sql, {
    organizationName: "テスト美容室", locationName: "テスト美容室 本店", slug: "test-salon-accounts", industry: "beauty_salon",
    ownerName: "山田 花子", ownerEmail: "Owner.Accounts@Example.com", trialDays: 14,
  });
  orgId = created.organizationId;
  ownerLink = created.setupUrl;
  const [u] = await sql<{ id: string }[]>`select id from auth.users where email = 'owner.accounts@example.com'`;
  ownerId = u.id;
});

afterAll(async () => {
  await sql.end();
});

describe("お客さまの企業の作成", () => {
  it("お試し・店舗・既定の設定・営業時間・オーナーができる", async () => {
    const [org] = await sql<{ plan_status: string; days: number }[]>`
      select plan_status, round(extract(epoch from trial_ends_at - now()) / 86400)::int days from public.organizations where id = ${orgId}`;
    expect(org).toEqual({ plan_status: "trial", days: 14 });
    const [{ hours }] = await sql<{ hours: number }[]>`
      select count(*)::int hours from public.business_hours h join public.locations l on l.id = h.location_id where l.organization_id = ${orgId}`;
    expect(hours).toBe(6);
    const [m] = await sql<{ role: string }[]>`select role from public.organization_members where organization_id = ${orgId} and user_id = ${ownerId}`;
    expect(m.role).toBe("owner");
    // パスワードはまだない（本人が設定リンクで決める）
    expect(await checkPassword(sql, ownerId, "")).toBe(false);
  });

  it("同じ予約ページの名前は使えない", async () => {
    await expect(createCustomer(sql, {
      organizationName: "別", locationName: "別", slug: "test-salon-accounts", industry: "other", ownerName: "別", ownerEmail: "other@example.com", trialDays: 14,
    })).rejects.toBeInstanceOf(AccountError);
  });

  it("作ったオーナーは自分の企業だけを見られる（RLS）", async () => {
    const orgs = await as(sql, ownerId, (tx) => tx<{ id: string }[]>`select id from public.organizations`);
    expect(orgs.map((o) => o.id)).toEqual([orgId]);
  });
});

describe("パスワード設定リンク", () => {
  it("1回だけ使え、パスワードが設定される", async () => {
    const token = tokenOf(ownerLink);
    expect(await findSetupToken(sql, token)).toMatchObject({ userId: ownerId, email: "owner.accounts@example.com" });
    expect(await redeemSetupToken(sql, token, "correct-horse-battery")).toBe(ownerId);
    expect(await checkPassword(sql, ownerId, "correct-horse-battery")).toBe(true);
    expect(await findSetupToken(sql, token)).toBeNull();
    await expect(redeemSetupToken(sql, token, "another-password-1")).rejects.toBeInstanceOf(AccountError);
  });

  it("発行し直すと前のリンクは使えない。期限切れも使えない", async () => {
    const first = tokenOf(await issueSetupLink(sql, ownerId, "reset"));
    const second = tokenOf(await issueSetupLink(sql, ownerId, "reset"));
    expect(await findSetupToken(sql, first)).toBeNull();
    expect(await findSetupToken(sql, second)).not.toBeNull();
    await sql`update app_private.setup_tokens set expires_at = now() - interval '1 second' where user_id = ${ownerId}`;
    await expect(redeemSetupToken(sql, second, "another-password-1")).rejects.toBeInstanceOf(AccountError);
    expect(await checkPassword(sql, ownerId, "correct-horse-battery")).toBe(true);
  });
});

describe("メンバーの招待", () => {
  it("スタッフを招待し、担当者と結び付けると自分の担当だけを判定できる", async () => {
    const [loc] = await sql<{ id: string }[]>`select id from public.locations where organization_id = ${orgId}`;
    const [staff] = await sql<{ id: string }[]>`
      insert into public.staff (organization_id, location_id, name) values (${orgId}, ${loc.id}, '佐藤') returning id`;
    const url = await inviteMember(sql, { organizationId: orgId, email: "staff.accounts@example.com", displayName: "佐藤", role: "staff", staffId: staff.id });
    expect(url).toContain("/setup/");
    const [u] = await sql<{ id: string }[]>`select id from auth.users where email = 'staff.accounts@example.com'`;
    const mine = await as(sql, u.id, (tx) => tx<{ ids: string[] }[]>`select app_private.my_staff_ids() ids`);
    expect(mine[0].ids).toEqual([staff.id]);
    // 同じ人をもう一度は招待できない
    await expect(inviteMember(sql, { organizationId: orgId, email: "staff.accounts@example.com", displayName: "佐藤", role: "staff" }))
      .rejects.toBeInstanceOf(AccountError);
  });

  it("すでにパスワードを持つ人は、リンクなしで追加される", async () => {
    const other = await createCustomer(sql, {
      organizationName: "別の店", locationName: "別の店", slug: "test-other-accounts", industry: "other", ownerName: "鈴木", ownerEmail: "suzuki.accounts@example.com", trialDays: 14,
    });
    expect(other.setupUrl).toContain("/setup/");
    const url = await inviteMember(sql, { organizationId: other.organizationId, email: "owner.accounts@example.com", displayName: "山田", role: "manager" });
    expect(url).toBe("");
  });
});

describe("お試し期限・停止", () => {
  it("期限内は予約を受け付け、期限を過ぎると受け付けない", async () => {
    expect((await getPublicLocation(sql, "test-salon-accounts"))!.enabled).toBe(true);
    await sql`update public.organizations set trial_ends_at = now() - interval '1 minute' where id = ${orgId}`;
    expect((await getPublicLocation(sql, "test-salon-accounts"))!.enabled).toBe(false);
    await sql`update public.organizations set plan_status = 'active' where id = ${orgId}`;
    expect((await getPublicLocation(sql, "test-salon-accounts"))!.enabled).toBe(true);
    await sql`update public.organizations set plan_status = 'suspended' where id = ${orgId}`;
    expect((await getPublicLocation(sql, "test-salon-accounts"))!.enabled).toBe(false);
  });

  it("停止中の企業の通知は送らずに記録する", async () => {
    const [loc] = await sql<{ id: string }[]>`select id from public.locations where organization_id = ${orgId}`;
    const [event] = await sql<{ id: string }[]>`
      insert into public.notification_events (organization_id, location_id, type, dedupe_key, payload)
      values (${orgId}, ${loc.id}, 'booking_confirmed', 'test-accounts-stopped', '{"customer_email":"c@example.com","customer_name":"客"}')
      returning id`;
    await processNotifications(sql, { organizationId: orgId });
    const [d] = await sql<{ status: string; last_error: string }[]>`select status, last_error from public.notification_deliveries where event_id = ${event.id}`;
    expect(d).toEqual({ status: "skipped", last_error: "ご利用期間外のため送信していません" });
    await sql`update public.organizations set plan_status = 'active' where id = ${orgId}`;
  });
});

describe("全データの書き出し", () => {
  it("表ごとの CSV が入った ZIP になり、ほかの企業のデータ・秘密の列は入らない", async () => {
    const { filename, zip } = await exportOrganization(sql, orgId);
    expect(filename).toMatch(/^reserveflow-export-\d{4}-\d{2}-\d{2}\.zip$/);
    const dir = mkdtempSync(path.join(tmpdir(), "rf-export-"));
    const file = path.join(dir, filename);
    writeFileSync(file, zip);
    const list = execFileSync("unzip", ["-Z1", file]).toString().trim().split("\n");
    expect(list).toContain("05_メンバー.csv");
    expect(list).toContain("15_予約.csv");
    expect(list).toContain("13_顧客.csv");
    expect(list).toHaveLength(19);
    const members = execFileSync("unzip", ["-p", file, "05_メンバー.csv"]).toString();
    expect(members).toContain("owner.accounts@example.com");
    expect(members).toContain("staff.accounts@example.com");
    expect(members).not.toContain("suzuki.accounts@example.com");
    expect(members).not.toMatch(/\$2[aby]\$/); // パスワードのハッシュを含まない
    const bookings = execFileSync("unzip", ["-p", file, "15_予約.csv"]).toString();
    expect(bookings).not.toContain("manage_token_hash");
    const staff = execFileSync("unzip", ["-p", file, "06_スタッフ.csv"]).toString();
    expect(staff).toContain("佐藤");
  });
});
