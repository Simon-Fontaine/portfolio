/** Other job-search actions reported to the Forem (sessions, tests, contacts…). */
import { desc, eq, isNull } from "drizzle-orm";
import { nowIso } from "./dates";
import type { HubContext } from "./db";
import { activities } from "./schema";
import { activityInput, activityPatch, parsePatch } from "./validation";

export function listActivities(ctx: HubContext) {
  return ctx.db
    .select()
    .from(activities)
    .where(isNull(activities.deletedAt))
    .orderBy(desc(activities.date), desc(activities.id))
    .all();
}

export function createActivity(ctx: HubContext, input: unknown) {
  const data = activityInput.parse(input);
  const now = nowIso();
  return ctx.db
    .insert(activities)
    .values({ ...data, createdAt: now, updatedAt: now })
    .returning({ id: activities.id })
    .get();
}

export function updateActivity(ctx: HubContext, id: number, patch: unknown) {
  const data = parsePatch(activityPatch, patch);
  ctx.db
    .update(activities)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(activities.id, id))
    .run();
}

export function setActivityDeleted(
  ctx: HubContext,
  id: number,
  deleted: boolean,
) {
  ctx.db
    .update(activities)
    .set({ deletedAt: deleted ? nowIso() : null, updatedAt: nowIso() })
    .where(eq(activities.id, id))
    .run();
}
