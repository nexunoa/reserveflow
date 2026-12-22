import "server-only";
/**
 * 企業の全データの書き出し（解約時にお返しする・お客さまがいつでも手元に保存できる）。
 * 表ごとに CSV を作り、1つの ZIP にまとめる。権限の確認は呼ぶ側で済ませる。
 * 予約の確認リンクの値（manage_token_hash）など、内部の秘密に当たる列は含めない。
 */
import type { Sql } from "postgres";
import { toCsv } from "./csv";
import { createZip } from "./zip";

/** [ファイル名, 表, 除く列] の順に書き出す */
const TABLES: [string, string, string[]][] = [
  ["01_店舗.csv", "locations", []],
  ["02_予約受付の設定.csv", "tenant_settings", []],
  ["03_営業時間.csv", "business_hours", []],
  ["04_休業日・特別営業.csv", "business_hour_exceptions", []],
  ["06_スタッフ.csv", "staff", []],
  ["07_スタッフの勤務.csv", "staff_schedules", []],
  ["08_スタッフの休暇.csv", "staff_time_off", []],
  ["09_メニュー・サービス.csv", "services", []],
  ["10_サービスの担当者.csv", "service_staff", []],
  ["11_設備.csv", "resources", []],
  ["12_サービスの必要設備.csv", "service_resources", []],
  ["13_顧客.csv", "customers", []],
  ["14_顧客メモ.csv", "customer_notes", []],
  ["15_予約.csv", "bookings", ["manage_token_hash"]],
  ["16_予約の設備.csv", "booking_resources", []],
  ["17_予約の変更履歴.csv", "booking_status_history", []],
  ["18_通知.csv", "notification_deliveries", []],
];

export async function exportOrganization(sql: Sql, organizationId: string): Promise<{ filename: string; zip: Uint8Array }> {
  const [org] = await sql<{ name: string }[]>`select name from public.organizations where id = ${organizationId}`;
  if (!org) throw new Error("企業が見つかりません");
  const files: { name: string; data: string }[] = [];
  for (const [name, table, omit] of TABLES) {
    const rows = await sql<Record<string, unknown>[]>`select * from ${sql("public." + table)} where organization_id = ${organizationId}`;
    const columns = (rows.columns?.map((c) => c.name) ?? []).filter((c) => !omit.includes(c));
    files.push({ name, data: toCsv(columns, rows) });
  }
  // メンバー（ログインできる人）。パスワードは含めない
  const members = await sql<Record<string, unknown>[]>`
    select m.id, m.display_name, u.email, m.role, m.is_active, m.created_at
      from public.organization_members m join auth.users u on u.id = m.user_id
     where m.organization_id = ${organizationId} order by m.created_at`;
  files.splice(4, 0, { name: "05_メンバー.csv", data: toCsv(["id", "display_name", "email", "role", "is_active", "created_at"], members) });
  files.push({
    name: "はじめにお読みください.txt",
    data: [
      `${org.name} の ReserveFlow の全データです（${new Date().toISOString()} 時点）。`,
      "",
      "・表ごとの CSV（UTF-8・BOM 付き）です。Excel でそのまま開けます。",
      "・日時は UTC（協定世界時）で記録しています。日本時間は 9 時間を足してください。",
      "・金額は円です。各表の id で、ほかの表の xxx_id とつながります（例：予約の customer_id は顧客の id）。",
      "",
    ].join("\r\n"),
  });
  const date = new Date().toISOString().slice(0, 10);
  return { filename: `reserveflow-export-${date}.zip`, zip: createZip(files) };
}
