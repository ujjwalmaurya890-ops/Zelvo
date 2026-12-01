export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "picked_up"
  | "out_for_delivery"
  | "delivered"
  | "rejected"
  | "cancelled"
  | "refund_pending"
  | "refunded"
  | "failed_payment";

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ["confirmed", "rejected", "cancelled", "failed_payment"],
  confirmed: ["preparing", "cancelled", "refund_pending"],
  preparing: ["ready_for_pickup", "cancelled", "refund_pending"],
  ready_for_pickup: ["picked_up", "cancelled"],
  picked_up: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: ["refund_pending"],
  rejected: ["refund_pending", "refunded"],
  cancelled: ["refund_pending", "refunded"],
  refund_pending: ["refunded"],
  refunded: [],
  failed_payment: ["pending"],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Compute GST-inclusive or GST-exclusive breakdown in INR (rounded to 2 decimals)
 */
export function calculateGstAmount(
  amountInr: number,
  gstRatePct: number
): number {
  return Math.round(((amountInr * gstRatePct) / 100) * 100) / 100;
}
