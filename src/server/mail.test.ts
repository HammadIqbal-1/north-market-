import { afterEach, expect, test, vi } from "vitest";
import { inviteHtml, otpHtml, sendInviteMail } from "./mail";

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

test("the invite email is branded HTML, and a name typed by the admin cannot inject markup", () => {
  const out = inviteHtml("sam@example.com", 'Sam <script>alert(1)</script> "x"', "482915", "https://stock.example.com/join");
  expect(out).toContain("482915");
  expect(out).toContain('href="https://stock.example.com/join"');
  expect(out).toContain("Welcome, Sam &lt;script&gt;alert(1)&lt;/script&gt; &quot;x&quot;");
  expect(out).not.toContain("<script>");
});

test("the reset email carries the code and the steps, and no link at all", () => {
  const out = otpHtml("482915", "reset");
  expect(out).toContain("482915");
  expect(out).toContain("keep it open in the same browser");
  expect(out).not.toContain("href="); // nothing to click, nothing built from a request header
});
