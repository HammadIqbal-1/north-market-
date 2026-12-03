import { BillScreen } from "@/components/billing/bill-screen";

export const metadata = { title: "Sales" };

export default function Page() {
  return <BillScreen kind="sale" />;
}
