import { describe, expect, test } from "vitest";
import { commandSchema, pushBodySchema } from "./sync";

const sale = {
  kind: "bill", transactionId: "t-1", clientCreatedAt: 1,
  payload: { id: "b-1", kind: "sale", billNo: "S-WH1-0001", warehouseId: "w-1", lines: [{ productId: "p-1", name: "Lamp", sku: "L1", quantity: 2, unitPrice: 10 }] },
};
const move = { kind: "movement", transactionId: "m-1", clientCreatedAt: 1, payload: { transactionId: "m-1", productId: "p-1", warehouseId: "w-1", type: "stock_in", quantityDelta: 5 } };

describe("push command schema", () => {
  test("accepts a minimal sale bill", () => {
    expect(commandSchema.safeParse(sale).success).toBe(true);
  });
  test("rejects object-valued ids such as {$ne: null}", () => {
    expect(commandSchema.safeParse({ ...sale, payload: { ...sale.payload, warehouseId: { $ne: null } } }).success).toBe(false);
    expect(commandSchema.safeParse({ ...move, transactionId: { $gt: "" } }).success).toBe(false);
  });
  test("rejects unknown keys such as balance, userId and total", () => {
    expect(commandSchema.safeParse({ ...move, payload: { ...move.payload, balance: 999 } }).success).toBe(false);
    expect(commandSchema.safeParse({ ...move, payload: { ...move.payload, userId: "someone-else" } }).success).toBe(false);
    expect(commandSchema.safeParse({ ...sale, payload: { ...sale.payload, total: 1 } }).success).toBe(false);
  });
  test("rejects fractional, zero and oversized quantities", () => {
    const line = (quantity: number) => ({ ...sale, payload: { ...sale.payload, lines: [{ ...sale.payload.lines[0], quantity }] } });
    for (const q of [0, 1.5, -1, 1_000_001]) expect(commandSchema.safeParse(line(q)).success).toBe(false);
    for (const d of [0, 0.5, 1_000_001]) expect(commandSchema.safeParse({ ...move, payload: { ...move.payload, quantityDelta: d } }).success).toBe(false);
  });
  test("rejects an unknown kind, including user changes", () => {
    expect(commandSchema.safeParse({ kind: "user", transactionId: "u", clientCreatedAt: 1, payload: { id: "u", role: "owner" } }).success).toBe(false);
  });
  test("rejects a 51-item batch and a 10 MB string", () => {
    expect(pushBodySchema.safeParse({ deviceId: "d", items: Array(51).fill(move) }).success).toBe(false);
    expect(pushBodySchema.safeParse({ deviceId: "d", items: Array(50).fill(move) }).success).toBe(true);
    expect(commandSchema.safeParse({ ...move, payload: { ...move.payload, reason: "x".repeat(10_000_000) } }).success).toBe(false);
  });
  test("rejects a bill or return number the barcode cannot print (non-ASCII, control characters)", () => {
    const bill = (billNo: string) => ({ ...sale, payload: { ...sale.payload, billNo } });
    for (const n of ["S-é-1", "S-\u0000-1", "S-\n-1", "売上-1"]) expect(commandSchema.safeParse(bill(n)).success).toBe(false);
    expect(commandSchema.safeParse(bill("S-WH1-0001")).success).toBe(true);
    const ret = (returnNo: string) => ({ kind: "return", transactionId: "r-1", clientCreatedAt: 1, payload: { id: "r-1", returnNo, billId: "b-1", billNo: "S-1", warehouseId: "w-1", lines: sale.payload.lines, reason: "other", restock: true } });
    expect(commandSchema.safeParse(ret("R-é")).success).toBe(false);
    expect(commandSchema.safeParse(ret("R-WH1-0001")).success).toBe(true);
  });
});
