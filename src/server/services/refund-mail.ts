import "server-only";
import { limit } from "../auth";
import { sendRefundRequestMail } from "../mail";
import { UserModel } from "../models";
import type { Me } from "../session";
import type { RefundRequest } from "./ledger";

/**
 * Tells every active admin about new refund requests. Capped per salesman so a broken or hostile device can't flood inboxes;
 * the waiting list in the app still shows every request. A failed mail never affects the request itself.
 */
export async function notifyAdmins(by: Me, requests: RefundRequest[], appUrl?: string) {
  const admins = await UserModel.find({ role: "owner", active: true }).select("email").lean<{ email: string }[]>();
  for (const r of requests) {
    try {
      await limit(`refund-mail:${by.id}`, 20, 3600);
    } catch {
      return;
    }
    for (const a of admins)
      await sendRefundRequestMail(a.email, { who: by.name, ...r }, appUrl && `${appUrl}/returns`)
        .catch((e) => console.error("refund mail failed", e instanceof Error ? e.message : "unknown"));
  }
}
