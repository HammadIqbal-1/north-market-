import { LineCapStyle, PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { formatMoney } from "@/lib/format";
import type { RefundRequest } from "./services/ledger";

const [W, H, M] = [595, 842, 44]; // A4, in points
// The brand colours of globals.css: a PDF has no CSS variables.
const NAVY = rgb(0.043, 0.106, 0.18), MINT = rgb(0.176, 0.831, 0.655), ON_MINT = rgb(0.02, 0.125, 0.098), WHITE = rgb(1, 1, 1);
const MUTED = rgb(0.337, 0.416, 0.502), LINE = rgb(0.86, 0.89, 0.93), PANEL = rgb(0.949, 0.961, 0.976), MARK = rgb(0.98, 0.918, 0.918);
/** Right edge of the number columns; the item name takes what is left. */
const COLS = { sold: 322, price: 400, amount: 480, returning: W - M - 8 };
const FOOT = 74;

/**
 * The built-in fonts only draw Western European letters; anything else becomes "?" so a name can never break the file.
 * ponytail: embed a Unicode font if the shop starts naming products or customers in Urdu or another script.
 */
const safe = (v: string) => v.replace(/[\u00a0\u202f]/g, " ").replace(/[^\x20-\x7e\xa1-\xff]/g, "?");
function fit(v: string, font: PDFFont, size: number, width: number) {
  let out = safe(v);
  if (font.widthOfTextAtSize(out, size) <= width) return out;
  while (out && font.widthOfTextAtSize(`${out}...`, size) > width) out = out.slice(0, -1);
  return `${out}...`;
}

/** The whole bill on the business letterhead, returned pieces marked. */
export async function billPdf(r: RefundRequest & { who: string }, when: (ts: number) => string = (ts) => new Date(ts).toISOString().slice(0, 16).replace("T", " ") + " UTC") {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(safe(`Bill ${r.billNo}`));
  let page = doc.addPage([W, H]);
  let y = H - M;

  const text = (v: string, x: number, { size = 10, font = regular, color = NAVY, right = false, width = W - M - x } = {}) => {
    const s = fit(v, font, size, width);
    page.drawText(s, { x: right ? x - font.widthOfTextAtSize(s, size) : x, y, size, font, color });
  };
  const box = (x: number, top: number, width: number, height: number, color = PANEL) => page.drawRectangle({ x, y: top - height, width, height, color });
  const rule = (color = LINE, thickness = 1, from = M, to = W - M) => page.drawLine({ start: { x: from, y }, end: { x: to, y }, thickness, color });

  /** The N mark from components/brand/logo.tsx, drawn from the same paths. */
  const mark = (x: number, top: number, size: number) => {
    const at = { x, y: top, scale: size / 120 };
    page.drawSvgPath("M28 0H92Q120 0 120 28V92Q120 120 92 120H28Q0 120 0 92V28Q0 0 28 0Z", { ...at, color: MINT });
    page.drawSvgPath("M34 90V34L86 90V34", { ...at, borderColor: ON_MINT, borderWidth: 14, borderLineCap: LineCapStyle.Round });
    page.drawSvgPath("M92 14l3 8 8 3-8 3-3 8-3-8-8-3 8-3z", { ...at, color: ON_MINT });
  };

  const letterhead = () => {
    box(0, H, W, 8, MINT);
    mark(M, H - 30, 42);
    y = H - 50; text("The North Stock", M + 54, { size: 19, font: bold, width: 240 });
    y -= 16; text("Know what is on every shelf.", M + 54, { size: 9, color: MUTED, width: 240 });
    const contact = [process.env.BUSINESS_ADDRESS, process.env.BUSINESS_PHONE, process.env.BUSINESS_EMAIL].filter((v): v is string => !!v);
    y = H - 40;
    for (const line of contact) { text(line, W - M, { size: 9, color: MUTED, right: true, width: 220 }); y -= 13; }
    y = H - 88; rule(NAVY, 1.5);
  };

  const tableHead = () => {
    box(M, y + 15, W - 2 * M, 23, NAVY);
    const o = { size: 9, font: bold, color: WHITE, width: 70 };
    text("ITEM", M + 8, { ...o, width: 150 });
    text("SOLD", COLS.sold, { ...o, right: true });
    text("PRICE", COLS.price, { ...o, right: true });
    text("AMOUNT", COLS.amount, { ...o, right: true });
    text("RETURNING", COLS.returning, { ...o, right: true });
    y -= 26;
  };
  /** Starts a new letterhead page when fewer than `space` points are left above the footer. */
  const need = (space: number, head = false) => {
    if (y >= FOOT + space) return;
    page = doc.addPage([W, H]); letterhead(); y -= 34;
    if (head) tableHead();
  };

  letterhead();
  y -= 32; text("REFUND REQUEST", M, { size: 16, font: bold });
  text(`No. ${r.billNo}`, W - M, { size: 11, font: bold, right: true, width: 220 });
  y -= 15; text("Waiting for approval", M, { color: MUTED });

  // Two panels side by side: who the money goes to, and which sale it was.
  const top = (y -= 14), half = (W - 2 * M - 12) / 2, right = M + half + 12;
  box(M, top, half, 84); box(right, top, half, 84);
  y = top - 18; text("CUSTOMER", M + 12, { size: 8, font: bold, color: MUTED }); text("SALE", right + 12, { size: 8, font: bold, color: MUTED });
  y -= 18; text(r.customerName ?? "Walk-in customer", M + 12, { size: 13, font: bold, width: half - 24 });
  const facts: [string, string][] = [
    ["Sold", when(r.soldAt)],
    ["Warehouse", r.warehouse],
    ["Served by", r.who],
    ...(r.clientNo && r.clientNo !== r.billNo ? [["Receipt", r.clientNo] as [string, string]] : []),
  ];
  for (const [k, v] of facts) { text(k, right + 12, { size: 9, color: MUTED, width: 56 }); text(v, right + 72, { size: 9, width: half - 84 }); y -= 13; }

  y = top - 104; text("Reason:", M, { color: MUTED, width: 50 }); text(`${r.reason.replace(/_/g, " ")}${r.restock ? "" : "  (faulty: will not be restocked)"}`, M + 50, { font: bold });
  y -= 34;
  tableHead();
  for (const i of r.items) {
    need(30, true);
    if (i.returning) box(M, y + 15, W - 2 * M, 30, MARK);
    text(i.name, M + 8, { font: bold, width: COLS.sold - M - 52 });
    text(String(i.sold), COLS.sold, { right: true, width: 40 });
    text(formatMoney(i.unitPrice), COLS.price, { right: true, width: 70 });
    text(formatMoney(i.sold * i.unitPrice), COLS.amount, { right: true, width: 76 });
    text(i.returning ? String(i.returning) : "-", COLS.returning, { right: true, width: 40, font: i.returning ? bold : regular });
    y -= 11; text(i.sku, M + 8, { size: 8, color: MUTED, width: 200 });
    y -= 8; rule(); y -= 17;
  }

  // Totals and signatures stay together.
  need(150);
  y -= 4; text("Bill total", COLS.price, { color: MUTED, right: true, width: 90 }); text(formatMoney(r.billTotal), COLS.returning, { right: true, width: 130 });
  y -= 16; box(COLS.price - 100, y, W - M - (COLS.price - 100), 30, NAVY);
  y -= 20; text("TO REFUND", COLS.price - 88, { size: 11, font: bold, color: WHITE, width: 90 }); text(formatMoney(r.total), COLS.returning, { size: 14, font: bold, color: MINT, right: true, width: 130 });
  y -= 76;
  rule(MUTED, 0.75, M, M + 200); rule(MUTED, 0.75, W - M - 200, W - M);
  y -= 13; text("Approved by / date", M, { size: 9, color: MUTED }); text("Customer signature", W - M - 200, { size: 9, color: MUTED });

  const pages = doc.getPages();
  pages.forEach((p, n) => {
    page = p;
    y = 52; rule(MINT, 2);
    y = 36; text("This is a computer-generated document from The North Stock.", M, { size: 8, color: MUTED });
    text(`${r.billNo}  -  page ${n + 1} of ${pages.length}`, W - M, { size: 8, color: MUTED, right: true, width: 200 });
  });
  return doc.save();
}
