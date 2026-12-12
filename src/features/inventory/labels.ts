import type { MovementType } from "@/types/inventory";

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  opening: "Opening balance",
  stock_in: "Stock in",
  stock_out: "Stock out",
  return: "Customer return",
  adjustment: "Adjustment",
  transfer_dispatch: "Transfer dispatched",
  transfer_receipt: "Transfer received",
};
