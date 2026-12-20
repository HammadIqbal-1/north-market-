import { afterEach, expect, test, vi } from "vitest";
import { sendInviteMail } from "./mail";

afterEach(() => vi.restoreAllMocks());

test("an invite mail points the person to choose their own password and carries no code or password", async () => {
  vi.stubEnv("SMTP_HOST", ""); // dev mode: the mail is printed instead of sent
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await sendInviteMail("sam@example.com", "Sam", "https://stock.example.com");
  const out = String(log.mock.calls[0]?.[0]);
  expect(out).toContain("https://stock.example.com/forgot");
  expect(out).toContain("sam@example.com");
  expect(out).not.toMatch(/\b\d{6}\b/); // no sign-in code in an invite
  vi.unstubAllEnvs();
});
