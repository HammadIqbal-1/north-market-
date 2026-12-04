import Image from "next/image";

export const metadata = { title: "Sign in" };

export default function Login() {
  const field = "mt-1.5 h-12 w-full rounded-lg border border-border bg-surface px-3.5 text-base dark:bg-background";
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm">
        <Image src="/brand/north-primary.svg" alt="North Smart Houses" width={536} height={208} className="mx-auto h-auto w-56 dark:hidden" priority />
        <Image src="/brand/north-reversed.svg" alt="" width={536} height={208} className="mx-auto hidden h-auto w-56 rounded-xl dark:block" priority />
        <form className="mt-6 space-y-4 rounded-lg border border-border bg-surface p-6">
          <h1 className="text-2xl font-extrabold">Sign in</h1>
          <label className="block text-sm font-medium">
            Username
            <input name="username" autoComplete="username" required className={field} />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input name="password" type="password" autoComplete="current-password" required className={field} />
          </label>
          <button type="submit" className="h-12 w-full rounded-lg bg-ink font-semibold text-sand hover:bg-ink/90">
            Sign in
          </button>
        </form>
      </div>
    </main>
  );
}
