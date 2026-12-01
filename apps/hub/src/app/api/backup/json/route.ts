import { exportJsonBackup, todayBrussels } from "@portfolio/core";
import { NextResponse } from "next/server";
import { getHub } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const payload = exportJsonBackup(getHub());
    const text = `${JSON.stringify(payload, null, 2)}\n`;
    const filename = `hub-backup-${todayBrussels()}.json`;
    return new NextResponse(text, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
