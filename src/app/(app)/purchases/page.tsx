import { BillScreen } from "@/components/billing/bill-screen";

export const metadata = { title: "Purchases" };

export default function Page() {
  return <BillScreen kind="purchase" />;
}
