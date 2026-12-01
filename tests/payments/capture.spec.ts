import { describe, expect, it } from "vitest";
import { gatewayPaymentSchema, inrToPaise, isCapturedPayment, matchesExpectedPayment } from "@/lib/payments/capture";

const payment = {
  entity: "payment", id: "pay_a", order_id: "order_a", amount: 10001,
  currency: "INR", status: "captured", captured: true,
} as const;
const expected = {
  paymentId: "pay_a", gatewayOrderId: "order_a", paymentAmountInr: "100.01",
  orderTotalInr: "100.01", currency: "INR",
};

describe("exact money and capture evidence validation", () => {
  it.each([["100.01", 10001], [100.01, 10001], [1.1, 110], ["0.29", 29],
    ["9999999999.99", 999999999999]])("converts %s rupees to integer paise without rounding", (rupees, paise) => {
    expect(inrToPaise(rupees)).toBe(paise);
  });
  it.each([null, undefined, {}, "", " ", "0", -1, "-1", "100.001", 1.005,
    Number.NaN, Number.POSITIVE_INFINITY, "1e2", "90071992547409.92"])("rejects unsafe or malformed local money %s", (amount) => {
    expect(inrToPaise(amount)).toBeNull();
  });
  it("requires both amount records and identifiers to match", () => {
    expect(matchesExpectedPayment(payment, expected)).toBe(true);
    expect(matchesExpectedPayment(payment, { ...expected, orderTotalInr: "100.00" })).toBe(false);
    expect(matchesExpectedPayment(payment, { ...expected, paymentAmountInr: "100.00" })).toBe(false);
    expect(matchesExpectedPayment(payment, { ...expected, currency: "USD" })).toBe(false);
    expect(matchesExpectedPayment(payment, { ...expected, paymentId: "other" })).toBe(false);
    expect(matchesExpectedPayment(payment, { ...expected, gatewayOrderId: "other" })).toBe(false);
  });
  it("requires both explicit status and boolean capture, not just an authentic payment", () => {
    expect(isCapturedPayment(payment)).toBe(true);
    expect(isCapturedPayment({ ...payment, captured: false })).toBe(false);
    expect(isCapturedPayment({ ...payment, status: "authorized" })).toBe(false);
  });
  it.each([{ ...payment, captured: "true" }, { ...payment, amount: "10001" },
    { ...payment, amount: 10001.1 }, { ...payment, entity: "order" },
    { ...payment, amount: Number.MAX_SAFE_INTEGER + 1 }, {}])("rejects malformed gateway evidence %j", (data) => {
    expect(gatewayPaymentSchema.safeParse(data).success).toBe(false);
  });
});
