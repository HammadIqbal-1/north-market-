import { writeFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { expect, test } from "vitest";
import { billPdf } from "./bill-pdf";

const request = (count: number, name = "Smart plug") => ({
  who: "Ali Raza", customerName: "Sara Khan", billNo: "S-WH1-0001", clientNo: "S-NEW-1A2B3C", soldAt: 0, warehouse: "Main", billTotal: count * 49, total: 24.5, reason: "wrong_item", restock: true,
  items: Array.from({ length: count }, (_, i) => ({ name: `${name} ${i + 1}`, sku: `SP-${i + 1}`, sold: 2, unitPrice: 24.5, returning: i === 1 ? 1 : 0 })),
});

test("a short bill fits one page; a long one flows onto more, keeping every item", async () => {
  expect((await PDFDocument.load(await billPdf(request(2)))).getPageCount()).toBe(1);
  const long = await billPdf(request(200));
  expect((await PDFDocument.load(long)).getPageCount()).toBeGreaterThan(3);
  if (process.env.PDF_PREVIEW) writeFileSync(process.env.PDF_PREVIEW, await billPdf(request(30)));
});

test("names the built-in font can't draw, or that are very long, don't stop the PDF", async () => {
  await expect(billPdf(request(2, "لیمپ 灯 💡 café"))).resolves.toBeDefined();
  await expect(billPdf({ ...request(2, "x".repeat(120)), who: "علی", warehouse: "w".repeat(40) })).resolves.toBeDefined();
});
