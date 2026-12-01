import { eq } from "drizzle-orm";
import { nowIso } from "./dates";
import type { HubContext } from "./db";
import { settings } from "./schema";
import { settingsInput } from "./validation";

export function getSettings(ctx: HubContext) {
  const row = ctx.db.select().from(settings).get();
  if (!row) throw new Error("Settings row missing.");
  return row;
}

export function updateSettings(ctx: HubContext, input: unknown) {
  const data = settingsInput.parse(input);
  ctx.db
    .update(settings)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(settings.id, 1))
    .run();
}
