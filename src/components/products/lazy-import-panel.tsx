"use client";

import dynamic from "next/dynamic";
import { ImportSkeleton } from "@/components/ui/route-skeletons";

/** The spreadsheet/CSV parsers are big, so they download only when the import screen opens. */
export const ImportPanel = dynamic(() => import("./import-panel").then((m) => m.ImportPanel), { loading: () => <ImportSkeleton /> });
