import { NextResponse } from "next/server";
import { AuthError, authorize } from "@/lib/auth";
import { db } from "@/lib/db";
import { exportOrganization } from "@/lib/export/organization";

export const maxDuration = 60;

/**
 * オーナー：自分の企業の全データを ZIP（表ごとの CSV）で書き出す。
 * ご利用期間が終わった後（お試し期限切れ・停止・解約）も、データを持ち帰れるように使える。
 */
export async function GET() {
  try {
    const ctx = await authorize("settings.manage", { allowStopped: true });
    const { filename, zip } = await exportOrganization(db(), ctx.organizationId);
    return new NextResponse(zip as unknown as BodyInit, {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
