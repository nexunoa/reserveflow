import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { cleanupExpiredDemos } from "@/lib/demo/create";
import { rebuildShowcase } from "@/lib/demo/showcase";
import { serverEnv } from "@/lib/env";
import { rejectUnlessCron } from "@/lib/security/cron";

export const maxDuration = 60;

/**
 * 毎日1回：期限切れのデモ環境と古いセッション・レート制限の記録を消し、
 * 見本の企業（公開予約ページ /book/demo-salon など）を今日基準で作り直す。
 * 公開予約ページから見本に入った予約もここで消えるため、共有の見本データが恒久的に書き換わらない。
 */
export async function GET(req: NextRequest) {
  const rejected = rejectUnlessCron(req);
  if (rejected) return rejected;
  const sql = db();
  const deleted = await cleanupExpiredDemos(sql);
  // 期限切れ・使用済みのパスワード設定リンクと運営者のログインも片付ける
  await sql`delete from app_private.setup_tokens where expires_at < now() - interval '30 days'`;
  await sql`delete from app_private.operator_sessions where expires_at < now()`;
  // 本番（お客さまに提供する環境）には見本の企業を作らない
  const rebuild = serverEnv.appMode !== "production";
  if (rebuild) await rebuildShowcase(sql);
  return NextResponse.json({ deletedDemoSessions: deleted, showcaseRebuilt: rebuild });
}
