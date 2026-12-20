import type { ClientSession } from "mongoose";
import { AuditLogModel, CounterModel } from "./models";

/** Next value of the server-wide change counter. Inside a transaction it commits with the change it stamps. */
export async function nextSeq(session: ClientSession | null): Promise<number> {
  const row = await CounterModel.findOneAndUpdate({ _id: "seq" }, { $inc: { n: 1 } }, { upsert: true, returnDocument: "after", session });
  return row.n;
}

/** Next official document number in a series, e.g. nextNo(s, "S-WH1") gives "S-WH1-0007". One counter per series, so it never repeats.
 * Inside a transaction the number rolls back with a failed command, so there are no gaps. */
export async function nextNo(session: ClientSession | null, series: string) {
  const row = await CounterModel.findOneAndUpdate({ _id: `no:${series}` }, { $inc: { n: 1 } }, { upsert: true, returnDocument: "after", session });
  return `${series}-${String(row.n).padStart(4, "0")}`;
}

/** Append-only. Pass only ids, counts and old/new values, never a password, code, token or cookie. */
export async function audit(session: ClientSession | null, actorId: string, action: string, entityType: string, entityId: string, meta?: Record<string, unknown>) {
  await AuditLogModel.create([{ actorId, action, entityType, entityId, meta }], { session });
}
