"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { AccountCard } from "@/components/layout/account-card";
import { SettingsView } from "@/components/settings/settings-view";
import { db } from "@/db/local-db";
import { listFailed } from "@/db/repositories/outbox";
import { discardFailed, retryFailed, syncNow } from "@/features/sync/engine";
import { ROLE_LABEL } from "@/lib/permissions/permissions";
import { useCan, useSession } from "@/features/auth/session";
import { useActiveWarehouse } from "@/features/inventory/use-active-warehouse";
import { usePref } from "@/features/settings/prefs";
import { useDarkMode } from "@/features/settings/theme";
import { useConnection } from "@/hooks/use-connection";
import { beep } from "@/lib/beep";
import { download } from "@/lib/download";

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";

/** Everything on this device, as one file. Photos are left out (they're large); the server will hold them. */
async function downloadBackup() {
  const [products, warehouses, stock, movements, bills, returns, transfers, users] = await Promise.all([
    
    db.products.toArray(), db.warehouses.toArray(), db.stock.toArray(), db.movements.toArray(), db.bills.toArray(), db.returns.toArray(), db.transfers.toArray(), db.users.toArray(),
  ]);
  const data = { app: "north-inventory", exportedAt: new Date().toISOString(), products: products.map((p) => ({ ...p, image: undefined })), warehouses, stock, movements, bills, returns, transfers, users };
  download(`north-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
}

export default function Settings() {
  const { name, role } = useSession();
  const canBackup = useCan("bills"); // a backup holds every user's bills
  const [dark, setDark] = useDarkMode();
  const [sound, setSound] = usePref("scanSound");
  const [shopAddress, setAddress] = usePref("shopAddress"), [shopPhone, setPhone] = usePref("shopPhone"), [taxNumber, setTax] = usePref("taxNumber"), [receiptFooter, setFooter] = usePref("receiptFooter");
  const { warehouses, active, select } = useActiveWarehouse();
  const connection = useConnection();
  const [storage, setStorage] = useState<{ used: number; quota: number } | null>(null);
  const [app, setApp] = useState<{ installed: boolean; offline: boolean } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [discardError, setDiscardError] = useState("");

  const counts = useLiveQuery(async () => ({
    products: await db.products.count(), bills: await db.bills.count(), movements: await db.movements.count(),
    waiting: await db.outbox.where("state").anyOf("pending", "syncing", "failed").count(),
  }), []);
  const failed = useLiveQuery(listFailed, []);

  useEffect(() => {
    void Promise.resolve(navigator.storage?.estimate?.()).then((e) => {
      if (e) setStorage({ used: e.usage ?? 0, quota: e.quota ?? 0 });
      setApp({ installed: matchMedia("(display-mode: standalone)").matches, offline: !!navigator.serviceWorker?.controller });
    });
  }, []);

  const setPref = { shopAddress: setAddress, shopPhone: setPhone, taxNumber: setTax, receiptFooter: setFooter };
  return (
    <SettingsView
      initials={initials(name)} name={name} roleLabel={ROLE_LABEL[role]} warehouseName={active?.name}
      connection={connection} waiting={counts?.waiting} offlineReady={app === null ? null : app.offline}
      dark={dark} onDark={setDark}
      prefs={{ shopAddress, shopPhone, taxNumber, receiptFooter }} onPref={(k, v) => setPref[k](v)}
      sound={sound} onSound={setSound} onTestSound={() => { if (!sound) setSound(true); setTimeout(() => beep(true), 0); }}
      warehouses={warehouses} activeId={active?.id ?? ""} onWarehouse={select}
      failed={failed ?? []} discardError={discardError}
      onDiscard={(id) => void discardFailed(id).then(() => setDiscardError(""), (e: Error) => setDiscardError(e.message))}
      onRetry={() => void retryFailed().then(syncNow)}
      counts={counts} storage={storage} canBackup={canBackup} onBackup={() => void downloadBackup()}
      app={app} syncing={syncing} onSync={() => { setSyncing(true); void syncNow().finally(() => setSyncing(false)); }}
      account={<AccountCard className="px-4 py-4 md:px-5" />}
    />
  );
}
