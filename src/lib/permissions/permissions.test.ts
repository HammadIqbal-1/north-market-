import { expect, it } from "vitest";
import { allowed, homeFor, navFor } from "./nav";
import { can } from "./permissions";

it("admins can do everything; salesmen never see cost or change stock", () => {
  expect(["cost", "stock", "bills"].every((p) => can("owner", p as never))).toBe(true);
  expect(["cost", "stock", "bills"].some((p) => can("warehouse", p as never))).toBe(false);
});

it("a salesman only reaches Sales, Returns, Inventory stock, Transfers (to receive), Products and their own Settings, and starts on Sales", () => {
  const hrefs = navFor("warehouse").flatMap((g) => g.items.map((i) => i.href));
  expect(hrefs).toEqual(["/sales", "/returns", "/inventory", "/transfers", "/products", "/settings"]);
  expect(homeFor("warehouse")).toBe("/sales");
  for (const path of ["/dashboard", "/reports", "/purchases", "/transfers/new", "/users", "/warehouses", "/inventory/movements"]) {
    expect(allowed("warehouse", path), path).toBe(false);
    expect(allowed("owner", path), path).toBe(true);
  }
  expect(allowed("warehouse", "/inventory")).toBe(true);
  expect(allowed("warehouse", "/settings")).toBe(true);
  expect(allowed("warehouse", "/transfers")).toBe(true);
  expect(allowed("warehouse", "/transfers/some-id")).toBe(true); // to receive
  expect(allowed("warehouse", "/transfers/new")).toBe(false);
  expect(allowed("warehouse", "/products/abc")).toBe(true);
});
