import { errorResponse, fileResponse } from "@/lib/download";
import { getHub } from "@/lib/hub";
import { exportBackup, todayBrussels } from "@/server";

export const dynamic = "force-dynamic";

/** The whole hub (records and files) as one SQLite file. */
export async function GET() {
  try {
    return fileResponse(exportBackup(getHub()), {
      filename: `hub-${todayBrussels()}.sqlite`,
      mime: "application/vnd.sqlite3",
    });
  } catch (error) {
    return errorResponse(error);
  }
}
