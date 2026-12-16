import { expect, test } from "vitest";
import { hashPassword, verifyPassword } from "./password";

test("hash verifies only the right password, and salts differ", async () => {
  const h = await hashPassword("correct horse");
  expect(await verifyPassword("correct horse", h)).toBe(true);
  expect(await verifyPassword("wrong", h)).toBe(false);
  expect(await verifyPassword("x", "garbage")).toBe(false);
  expect(await hashPassword("correct horse")).not.toBe(h);
});
