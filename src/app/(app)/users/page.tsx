"use client";

import { UserRowsSkeleton } from "@/components/ui/skeleton";
import { PageHero } from "@/components/ui/page-hero";
import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TextField } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { db } from "@/db/local-db";
import { cancelInvite, editUser, inviteUser, listInvites, resendInvite } from "@/db/repositories/users";
import type { WireInvite } from "@/lib/api/admin";
import { useSession } from "@/features/auth/session";
import { ApiError } from "@/lib/api/auth";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { userSchema } from "@/lib/validation/user";
import { ROLE_LABEL } from "@/lib/permissions/permissions";
import type { AppUser, Role } from "@/types/inventory";

type Form = { id?: string; name: string; email: string; role: Role; warehouseIds: string[]; jobTitle: string } | null;

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

export default function Users() {
  const me = useSession();
  // ponytail: reads every movement and bill to count activity; fine at this scale, index by userId if it ever gets slow.
  const data = useLiveQuery(async () => {
    const [users, warehouses, movements, bills] = await Promise.all([db.users.toArray(), db.warehouses.toArray(), db.movements.toArray(), db.bills.toArray()]);
    const activity = new Map<string, { changes: number; bills: number; last: number }>();
    const get = (id: string) => activity.get(id) ?? { changes: 0, bills: 0, last: 0 };
    for (const m of movements) { const a = get(m.userId); activity.set(m.userId, { ...a, changes: a.changes + 1, last: Math.max(a.last, m.clientCreatedAt) }); }
    for (const b of bills) { const a = get(b.createdBy); activity.set(b.createdBy, { ...a, bills: a.bills + 1 }); }
    return { users: users.sort((a, b) => Number(b.active) - Number(a.active) || a.role.localeCompare(b.role) || a.name.localeCompare(b.name)), warehouses, activity };
  }, []);

  const [form, setForm] = useState<Form>(null);
  const [errors, setErrors] = useState<{ name?: string; email?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState<AppUser | null>(null);
  const [offError, setOffError] = useState<string>();

  const [invites, setInvites] = useState<WireInvite[] | null>(null);
  const [inviteError, setInviteError] = useState("");
  const [notice, setNotice] = useState("");
  const loadInvites = useCallback(async () => {
    try { setInvites(await listInvites()); setInviteError(""); } catch (e) { setInviteError(e instanceof ApiError ? e.message : "Couldn't load pending invites."); }
  }, []);
  useEffect(() => { // first load; later reloads come from the buttons
    let live = true;
    listInvites().then((r) => live && setInvites(r), (e) => live && setInviteError(e instanceof ApiError ? e.message : "Couldn't load pending invites."));
    return () => { live = false; };
  }, []);
  async function inviteAction(fn: () => Promise<unknown>, done?: string) {
    try { await fn(); if (done) setNotice(done); await loadInvites(); } catch (e) { setInviteError(e instanceof ApiError ? e.message : "Couldn't do that. Try again."); }
  }

  const close = () => { setForm(null); setErrors({}); };
  const whName = (id: string) => data?.warehouses.find((w) => w.id === id)?.name ?? "Removed warehouse";

  async function submit() {
    if (!form) return;
    const parsed = userSchema.safeParse(form);
    if (!parsed.success) {
      const f = z.flattenError(parsed.error).fieldErrors;
      return setErrors({ name: f.name?.[0], email: f.email?.[0] });
    }
    setBusy(true);
    try {
      const { name, email, role, warehouseIds, jobTitle } = parsed.data;
      if (form.id) await editUser(form.id, { name, role, warehouseIds });
      else { await inviteUser({ name, email, role, warehouseIds, jobTitle }); setNotice(`Invite sent to ${email}. They open Sign in → “I’m a salesman” and enter the code from the email.`); void loadInvites(); }
      close();
    } catch (e) {
      setErrors({ form: e instanceof ApiError ? e.message : "Couldn't save. Try again." });
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!off) return;
    setBusy(true);
    try {
      await editUser(off.id, { active: false });
      setOff(null);
      setOffError(undefined);
    } catch (e) {
      setOffError(e instanceof ApiError ? e.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHero title="Users" subtitle="Who can sign in, and which warehouse each person works in."
        actions={<Button variant="light" onClick={() => setForm({ name: "", email: "", role: "warehouse", warehouseIds: [], jobTitle: "" })}><Plus aria-hidden className="size-5" />Add user</Button>}
        stats={data && [["People", String(data.users.filter((u) => u.active).length)], ["Owners", String(data.users.filter((u) => u.role === "owner").length)], ["Warehouse staff", String(data.users.filter((u) => u.role === "warehouse").length)], ["Removed", String(data.users.filter((u) => !u.active).length)]]} />
      <p className="mt-4 card p-3 text-sm text-muted">
        Each person signs in with their own account, even on a shared warehouse computer. After you add someone we email them a 6-digit code. They open Sign in → “I’m a salesman”, enter it, and choose their own password. Deleting a person blocks sign-in but keeps their history. Adding and changing people needs an internet connection.
      </p>

      {notice && <p role="status" className="mt-4 rounded-lg border border-border bg-sand/60 p-3 text-sm font-medium">{notice}</p>}
      {inviteError && <p role="alert" className="mt-4 text-sm font-medium text-maple">{inviteError}</p>}
      {invites && invites.length > 0 && (
        <section aria-labelledby="pending" className="mt-5">
          <h2 id="pending" className="pb-2 text-lg font-bold">Waiting to join <span className="text-sm font-normal text-muted">{invites.length}</span></h2>
          <ul className="divide-y divide-border overflow-hidden card">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{i.name}<span className="rounded-full bg-sand px-2 py-0.5 text-xs font-semibold">{ROLE_LABEL[i.role]}</span>{i.expired && <span className="rounded-full bg-maple/15 px-2 py-0.5 text-xs font-semibold text-maple">Expired</span>}</p>
                  <p className="text-sm text-muted">{i.jobTitle ? `${i.jobTitle} · ` : ""}{i.email} · {i.role === "owner" ? "All warehouses" : i.warehouseIds.map(whName).join(", ")}</p>
                  <p className="text-sm text-muted">Invited {formatDateTime(i.invitedAt)} · {i.expired ? "code expired" : `code works until ${formatDateTime(i.expiresAt)}`}</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => void inviteAction(() => resendInvite(i.id), `A new code was sent to ${i.email}.`)}>Resend</Button>
                  <Button size="sm" variant="secondary" onClick={() => void inviteAction(() => cancelInvite(i.id), `Invite for ${i.email} cancelled.`)}>Cancel</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data === undefined ? (
        <UserRowsSkeleton />
      ) : data.users.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-border p-8 text-center text-muted">No accounts on this device yet.</p>
      ) : (
        <>
        {([["", data.users.filter((u) => u.active)], ["Removed", data.users.filter((u) => !u.active)]] as const).map(([title, list]) => list.length > 0 && (
        <section key={title || "people"} aria-label={title || "People"} className="mt-5">
          {title && <h2 className="pb-2 text-lg font-bold">{title} <span className="text-sm font-normal text-muted">{list.length} · can&apos;t sign in, history kept</span></h2>}
        <ul className="divide-y divide-border overflow-hidden card">
          {list.map((u) => {
            const a = data.activity.get(u.id);
            return (
              <li key={u.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-3 p-4", !u.active && "opacity-70")}>
                <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-full bg-sand text-lg font-bold text-ink">{initials(u.name)}</span>
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <Link href={`/users/${u.id}`} className="hover:underline">{u.name}</Link>{u.id === me.id && <span className="text-sm font-normal text-muted">(you)</span>}
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", u.role === "owner" ? "bg-ink text-sand" : "bg-sand text-ink")}>{ROLE_LABEL[u.role]}</span>
                  </p>
                  <p className="text-sm text-muted">{u.jobTitle ? `${u.jobTitle} · ` : ""}{u.email ?? u.username} · {u.role === "owner" ? "All warehouses" : u.warehouseIds.map(whName).join(", ")}</p>
                  {u.invitedByName && <p className="text-sm text-muted">Invited by {u.invitedByName}{u.joinedAt ? ` · joined ${formatDateTime(u.joinedAt)}` : ""}</p>}
                  <p className="mt-0.5 text-sm text-muted">{a ? `${a.bills} ${a.bills === 1 ? "bill" : "bills"} · ${a.changes} stock ${a.changes === 1 ? "change" : "changes"}${a.last ? ` · last ${formatDateTime(a.last)}` : ""}` : "No activity on this device yet"}</p>
                </div>
                <div className="flex gap-2 [&>button]:w-20">
                  {u.active && <Button size="sm" variant="secondary" onClick={() => setForm({ id: u.id, name: u.name, email: u.email ?? u.username, role: u.role, warehouseIds: u.warehouseIds, jobTitle: u.jobTitle ?? "" })}>Edit</Button>}
                  {u.active
                    ? <Button size="sm" variant="secondary" disabled={u.id === me.id} title={u.id === me.id ? "You can't delete your own account" : undefined} onClick={() => { setOffError(undefined); setOff(u); }}>Delete</Button>
                    : <Button size="sm" variant="secondary" onClick={() => void editUser(u.id, { active: true }).catch(() => undefined)}>Restore</Button>}
                </div>
              </li>
            );
          })}
        </ul>
        </section>))}
        </>
      )}

      <ConfirmDialog open={form !== null} title={form?.id ? "Edit user" : "Add user"} confirmLabel={form?.id ? "Save" : "Add user"} busy={busy} error={errors.form} onConfirm={() => void submit()} onClose={close}>
        <div className="space-y-3">
          <TextField label="Full name" name="name" value={form?.name ?? ""} error={errors.name} onChange={(e) => setForm((f) => f && { ...f, name: e.target.value })} />
          {!form?.id && <TextField label="Job title (optional)" name="jobTitle" value={form?.jobTitle ?? ""} hint="For example: Counter staff." onChange={(e) => setForm((f) => f && { ...f, jobTitle: e.target.value })} />}
          <TextField label="Email" name="email" type="email" value={form?.email ?? ""} error={errors.email} autoCapitalize="none" disabled={!!form?.id} hint={form?.id ? "The email can't be changed." : "They sign in with this."} onChange={(e) => setForm((f) => f && { ...f, email: e.target.value })} />
          <div>
            <p className="text-sm font-medium">Role</p>
            <Segmented className="mt-1.5" label="Role" value={form?.role ?? "warehouse"} onChange={(role) => setForm((f) => f && { ...f, role })} options={[["warehouse", ROLE_LABEL.warehouse], ["owner", ROLE_LABEL.owner]]} />
            <p className="mt-1.5 text-sm text-muted">{form?.role === "owner" ? "Admins see everything and manage products, stock, users and settings." : "Salesmen sell and look up prices and stock in their own warehouse. They never see cost prices."}</p>
          </div>
          {form?.role === "warehouse" && (
            <fieldset>
              <legend className="text-sm font-medium">Works in</legend>
              <div className="mt-1.5 space-y-1">
                {data?.warehouses.filter((w) => w.active || form.warehouseIds.includes(w.id)).map((w) => (
                  <label key={w.id} className="flex min-h-11 items-center gap-3 card px-3 has-[:checked]:border-ink has-[:checked]:bg-sand/60 has-[:checked]:ring-1 has-[:checked]:ring-ink">
                    <input type="checkbox" className="size-5 accent-ink" checked={form.warehouseIds.includes(w.id)}
                      onChange={(e) => setForm((f) => f && { ...f, warehouseIds: e.target.checked ? [...f.warehouseIds, w.id] : f.warehouseIds.filter((x) => x !== w.id) })} />
                    {w.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
      </ConfirmDialog>

      <ConfirmDialog open={off !== null} title={`Delete ${off?.name ?? "this account"}?`} tone="danger" confirmLabel="Delete" busy={busy} error={offError} onConfirm={() => void disable()} onClose={() => { setOff(null); setOffError(undefined); }}>
        They are moved to Removed and can&apos;t sign in any more. Their bills and stock changes stay in the history, and you can restore them any time.
      </ConfirmDialog>
    </div>
  );
}
