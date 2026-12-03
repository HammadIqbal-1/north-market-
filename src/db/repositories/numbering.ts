import { db } from "@/db/local-db";

/** Next number in a per-device sequence. Must run inside a transaction that includes db.meta. */
export async function nextSeq(key: string): Promise<number> {
  const n = (((await db.meta.get(key))?.value as number | undefined) ?? 0) + 1;
  await db.meta.put({ key, value: n });
  return n;
}
