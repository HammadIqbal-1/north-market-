"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Bell } from "lucide-react";
import Link from "next/link";
import { unreadAnswers } from "@/db/repositories/returns";
import { useSession } from "@/features/auth/session";

/** The salesman's way to their notifications, with how many they haven't read. */
export function NotificationBell() {
  const { id } = useSession();
  const unread = useLiveQuery(() => unreadAnswers(id), [id]);
  return (
    <Link href="/notifications" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"} className="relative grid size-11 place-items-center rounded-full hover:bg-sand">
      <Bell aria-hidden className="size-5" />
      {unread ? <span aria-hidden className="absolute top-1 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-maple px-1.5 text-xs font-bold text-white tabular-nums">{unread}</span> : null}
    </Link>
  );
}
