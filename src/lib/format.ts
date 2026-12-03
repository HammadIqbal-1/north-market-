// ponytail: currency is still an open client decision (requirements §11); CAD until confirmed.
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
export const formatMoney = (n: number) => money.format(n);
export const formatDateTime = (ts: number) =>
  new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short" }).format(ts);
