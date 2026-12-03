// ponytail: currency is still an open client decision (requirements §11); CAD until confirmed.
const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" });
export const formatMoney = (n: number) => money.format(n);
/** Whole dollars, for totals where cents are noise and space is tight. */
const whole = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
export const formatTotal = (n: number) => whole.format(n);
export const formatDateTime = (ts: number) =>
  new Intl.DateTimeFormat("en-CA", { dateStyle: "medium", timeStyle: "short" }).format(ts);
export const formatDate = (ts: number) => new Intl.DateTimeFormat("en-CA", { dateStyle: "medium" }).format(ts);
export const formatTime = (ts: number) => new Intl.DateTimeFormat("en-CA", { timeStyle: "short" }).format(ts);
