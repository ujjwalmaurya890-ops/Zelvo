import { z } from "zod";

// Razorpay payment amounts are integer paise, not rupees. Do not coerce missing
// fields, numeric strings, truthy capture flags or fractional amounts.
export const gatewayPaymentSchema = z.object({
  entity: z.literal("payment"),
  id: z.string().min(1).max(128),
  order_id: z.string().min(1).max(128),
  status: z.enum(["created", "authorized", "captured", "refunded", "failed"]),
  captured: z.boolean(),
  amount: z.number().int().positive().safe(),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
export type GatewayPayment = z.infer<typeof gatewayPaymentSchema>;

// Parse NUMERIC(12,2) amounts without float multiplication/rounding. A malformed
// or higher-precision local amount must fail closed, not round into a match.
export function inrToPaise(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return null;
  const paise = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return paise > 0n && paise <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(paise) : null;
}

export function matchesExpectedPayment(
  payment: GatewayPayment,
  expected: {
    paymentId: string;
    gatewayOrderId: string;
    paymentAmountInr: unknown;
    orderTotalInr: unknown;
    currency: string;
  }
): boolean {
  const paymentPaise = inrToPaise(expected.paymentAmountInr);
  const orderPaise = inrToPaise(expected.orderTotalInr);
  return payment.id === expected.paymentId
    && payment.order_id === expected.gatewayOrderId
    && expected.currency === "INR" && payment.currency === "INR"
    && paymentPaise !== null && paymentPaise === orderPaise
    && payment.amount === paymentPaise;
}

export function isCapturedPayment(payment: GatewayPayment): boolean {
  return payment.status === "captured" && payment.captured === true;
}
