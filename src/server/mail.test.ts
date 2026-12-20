import { afterEach, expect, test, vi } from "vitest";
import { sendInviteMail } from "./mail";

afterEach(() => vi.restoreAllMocks());

test("an invite mail carries the code and the join link, never a password or the email in the link", async () => {
  vi.stubEnv("SMTP_HOST", ""); // dev mode: the mail is printed instead of sent
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await sendInviteMail("sam@example.com", "Sam", "482915", "https://stock.example.com");
  const out = String(log.mock.calls[0]?.[0]);
  expect(out).toContain("482915");
  expect(out).toContain("https://stock.example.com/join");
  expect(out).not.toContain("/join?"); // nothing personal in the address
  expect(out).not.toMatch(/password:/i);
  vi.unstubAllEnvs();
});
