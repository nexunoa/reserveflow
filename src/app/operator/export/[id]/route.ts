import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { exportOrganization } from "@/lib/export/organization";
import { isOperator } from "@/lib/operator/session";

export const maxDuration = 60;

/** 運営者：お客さまの企業の全データを ZIP で書き出す（解約時にお返しする） */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isOperator())) return NextResponse.json({ error: "運営者としてログインしてください" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.json({ error: "見つかりません" }, { status: 404 });
  const { filename, zip } = await exportOrganization(db(), id);
  return zipResponse(filename, zip);
}

function zipResponse(filename: string, zip: Uint8Array) {
  return new NextResponse(zip as unknown as BodyInit, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
