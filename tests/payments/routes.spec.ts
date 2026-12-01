import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), rpc: vi.fn(), from: vi.fn(), orderLookup: vi.fn(), paymentLookup: vi.fn(),
  paymentSignature: vi.fn(), webhookSignature: vi.fn(), gatewayCreate: vi.fn(), gatewayFetch: vi.fn(),
  rateLimit: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { getUser: mocks.auth } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));
vi.mock("@/lib/payments/razorpay", () => ({
  verifyRazorpayPaymentSignature: mocks.paymentSignature,
  verifyRazorpayWebhookSignature: mocks.webhookSignature,
  getRazorpayClient: () => ({ orders: { create: mocks.gatewayCreate }, payments: { fetch: mocks.gatewayFetch } }),
}));
vi.mock("@/lib/security/rate-limit", () => ({ checkRateLimit: mocks.rateLimit }));

import { POST as verify } from "@/app/api/payments/verify/route";
import { POST as webhook } from "@/app/api/payments/webhook/route";
import { POST as checkout } from "@/app/api/checkout/route";

const orderId = "00000000-0000-4000-8000-000000000060";
const callback = { orderId, razorpayOrderId: "rzp_order", razorpayPaymentId: "pay_a", razorpaySignature: "signed" };
const captured = { idempotent_replay: false, outcome: "applied", payment_status: "captured" };
const gatewayPayment = {
  entity: "payment", id: "pay_a", order_id: "rzp_order", amount: 10000,
  currency: "INR", status: "captured", captured: true,
};
const capturedEvent = {
  event: "payment.captured",
  payload: { payment: { entity: gatewayPayment } },
};
const request = (body: unknown, headers: Record<string, string> = {}) => new Request("https://example.test/api/payments", {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ data: { user: { id: "customer" } }, error: null });
  mocks.orderLookup.mockResolvedValue({ data: {
    id: orderId, user_id: "customer", grand_total_inr: "100.00", payment_method: "upi",
  }, error: null });
  mocks.paymentLookup.mockResolvedValue({ data: {
    id: "local-payment", gateway_order_id: "rzp_order", amount_inr: "100.00", currency: "INR",
  }, error: null });
  mocks.gatewayFetch.mockResolvedValue(gatewayPayment);
  mocks.from.mockImplementation((table: string) => {
    const query = { select: vi.fn(), eq: vi.fn(), maybeSingle: table === "orders" ? mocks.orderLookup : mocks.paymentLookup };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    return query;
  });
  mocks.rpc.mockResolvedValue({ data: captured, error: null });
  mocks.paymentSignature.mockReturnValue(true);
  mocks.webhookSignature.mockReturnValue(true);
  mocks.rateLimit.mockResolvedValue({ allowed: true });
});

describe("payment callback transaction boundary", () => {
  it("authenticates and verifies ownership and signature before invoking one atomic RPC", async () => {
    const response = await verify(request(callback));
    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("apply_razorpay_payment_event", expect.objectContaining({
      p_event_key: "verify:pay_a", p_expected_order_id: orderId,
      p_gateway_order_id: "rzp_order", p_gateway_payment_id: "pay_a", p_signature: "signed",
      p_capture: gatewayPayment,
    }));
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual(["orders", "payments"]);
    expect(mocks.gatewayFetch).toHaveBeenCalledExactlyOnceWith("pay_a");
  });
  it("does not treat a database error or null result as a successful replay", async () => {
    for (const result of [
      { data: null, error: { code: "08006" } }, { data: null, error: null },
      { data: null, error: { code: "P0002" } }, { data: null, error: { code: "P0001" } },
    ]) {
      mocks.rpc.mockResolvedValueOnce(result);
      const response = await verify(request(callback));
      expect(response.status).toBe(503);
      expect(response.headers.get("Retry-After")).toBe("5");
      expect(await response.json()).not.toHaveProperty("verified");
    }
  });
  it("returns conflict for a mismatched binding and refuses to verify refunded state", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "22023" } });
    expect((await verify(request(callback))).status).toBe(409);
    mocks.rpc.mockResolvedValueOnce({ data: { ...captured, payment_status: "refunded", outcome: "ignored" }, error: null });
    expect((await verify(request(callback))).status).toBe(409);
  });
  it("revalidates signatures on every duplicate callback", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ...captured, idempotent_replay: true }, error: null });
    expect(await (await verify(request(callback))).json()).toEqual({ verified: true, idempotentReplay: true });
    mocks.paymentSignature.mockReturnValue(false);
    expect((await verify(request(callback))).status).toBe(400);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("blocks anonymous requests and requests for another customer's order", async () => {
    mocks.auth.mockResolvedValueOnce({ data: { user: null }, error: null });
    expect((await verify(request(callback))).status).toBe(401);
    mocks.orderLookup.mockResolvedValueOnce({ data: { id: orderId, user_id: "other" }, error: null });
    expect((await verify(request(callback))).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("distinguishes lookup failure from not-found and never skips a transaction", async () => {
    mocks.orderLookup.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    expect((await verify(request(callback))).status).toBe(503);
    mocks.orderLookup.mockResolvedValueOnce({ data: null, error: null });
    expect((await verify(request(callback))).status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("capture verification before fulfillment", () => {
  it.each(["created", "authorized", "failed", "refunded"])("does not confirm a %s payment despite a valid callback signature", async (status) => {
    mocks.gatewayFetch.mockResolvedValueOnce({ ...gatewayPayment, status, captured: status === "refunded" });
    const response = await verify(request(callback));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ verified: false, paymentStatus: status });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each([
    { id: "another_payment" }, { order_id: "another_order" },
    { amount: 9999 }, { amount: 10001 }, { currency: "USD" }, { captured: false },
  ])("rejects mismatched capture data %j", async (change) => {
    mocks.gatewayFetch.mockResolvedValueOnce({ ...gatewayPayment, ...change });
    expect((await verify(request(callback))).status).toBe(409);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each([null, {}, { ...gatewayPayment, amount: "10000" }, { ...gatewayPayment, captured: "true" },
    { ...gatewayPayment, amount: 10000.5 }])("fails closed for malformed gateway response %j", async (data) => {
    mocks.gatewayFetch.mockResolvedValueOnce(data);
    expect((await verify(request(callback))).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("does not trust browser-supplied capture flags and amounts", async () => {
    mocks.gatewayFetch.mockResolvedValueOnce({ ...gatewayPayment, status: "authorized", captured: false });
    expect((await verify(request({ ...callback, captured: true, status: "captured", amount: 10000, currency: "INR" }))).status).toBe(409);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("returns a retryable error on gateway failure and can succeed on retry", async () => {
    mocks.gatewayFetch.mockRejectedValueOnce(new Error("gateway unavailable"));
    expect((await verify(request(callback))).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect((await verify(request(callback))).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("validates stored payment and order totals, currency, and method before confirming", async () => {
    for (const change of [{ amount_inr: "99.99" }, { currency: "USD" }]) {
      mocks.paymentLookup.mockResolvedValueOnce({ data: {
        id: "local-payment", gateway_order_id: "rzp_order", amount_inr: "100.00", currency: "INR", ...change,
      }, error: null });
      expect((await verify(request(callback))).status).toBe(409);
    }
    mocks.orderLookup.mockResolvedValueOnce({ data: {
      id: orderId, user_id: "customer", grand_total_inr: "101.00", payment_method: "upi",
    }, error: null });
    expect((await verify(request(callback))).status).toBe(409);
    mocks.orderLookup.mockResolvedValueOnce({ data: {
      id: orderId, user_id: "customer", grand_total_inr: "100.00", payment_method: "cod",
    }, error: null });
    expect((await verify(request(callback))).status).toBe(409);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("distinguishes payment lookup failure from a missing matching payment", async () => {
    mocks.paymentLookup.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
    expect((await verify(request(callback))).status).toBe(503);
    mocks.paymentLookup.mockResolvedValueOnce({ data: null, error: null });
    expect((await verify(request(callback))).status).toBe(409);
    expect(mocks.gatewayFetch).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("rechecks gateway capture status on duplicate callbacks", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ...captured, idempotent_replay: true }, error: null });
    expect((await verify(request(callback))).status).toBe(200);
    mocks.gatewayFetch.mockResolvedValueOnce({ ...gatewayPayment, status: "authorized", captured: false });
    expect((await verify(request(callback))).status).toBe(409);
    expect(mocks.gatewayFetch).toHaveBeenCalledTimes(2);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
});

describe("webhook acknowledgement semantics", () => {
  it("passes the stable gateway event ID and signed payload to the transaction", async () => {
    const response = await webhook(request(capturedEvent, {
      "x-razorpay-event-id": "evt_a", "x-razorpay-signature": "webhook-signature",
    }));
    expect(response.status).toBe(200);
    expect(mocks.webhookSignature).toHaveBeenCalledExactlyOnceWith(JSON.stringify(capturedEvent), "webhook-signature");
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("apply_razorpay_payment_event", expect.objectContaining({
      p_event_key: "webhook:evt_a", p_event_type: "payment.captured", p_payload: capturedEvent,
      p_gateway_order_id: "rzp_order", p_gateway_payment_id: "pay_a",
      p_capture: gatewayPayment,
    }));
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.gatewayFetch).not.toHaveBeenCalled();
  });
  it.each([{ status: "authorized", captured: false }, { status: "captured", captured: false },
    { captured: "true" }, { amount: "10000" }, { amount: 10000.5 }])("does not acknowledge malformed or uncaptured signed capture events %j", async (change) => {
    const body = { ...capturedEvent, payload: { payment: { entity: { ...gatewayPayment, ...change } } } };
    expect((await webhook(request(body))).status).toBe(503);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("uses a deterministic digest without a gateway event ID", async () => {
    await webhook(request(capturedEvent));
    await webhook(request(capturedEvent));
    const key = mocks.rpc.mock.calls[0][1].p_event_key;
    expect(key).toMatch(/^webhook-sha256:[a-f0-9]{64}$/);
    expect(mocks.rpc.mock.calls[1][1].p_event_key).toBe(key);
  });
  it("returns retryable errors for database outages, collisions, missing rows and null RPC results", async () => {
    for (const result of [
      { data: null, error: { code: "08006" } }, { data: null, error: { code: "P0002" } },
      { data: null, error: { code: "23505" } }, { data: null, error: { code: "22023" } },
      { data: null, error: null },
    ]) {
      mocks.rpc.mockResolvedValueOnce(result);
      const response = await webhook(request(capturedEvent));
      expect(response.status).toBe(503);
      expect(await response.json()).not.toHaveProperty("received");
    }
  });
  it("acknowledges duplicates and deliberately ignored late events only after RPC success", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { ...captured, idempotent_replay: true }, error: null });
    expect(await (await webhook(request(capturedEvent))).json()).toMatchObject({ received: true, idempotentReplay: true });
    mocks.rpc.mockResolvedValueOnce({ data: { ...captured, outcome: "ignored" }, error: null });
    expect(await (await webhook(request({ ...capturedEvent, event: "payment.failed" }))).json()).toMatchObject({ received: true, ignored: true });
  });
  it("rejects invalid signatures and malformed supported events before touching the database", async () => {
    mocks.webhookSignature.mockReturnValueOnce(false);
    expect((await webhook(request(capturedEvent))).status).toBe(401);
    for (const body of [null, [], {}, { event: "payment.captured" }, { event: "refund.processed", payload: null }]) {
      expect((await webhook(request(body))).status).toBe(400);
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("ignores unrelated event types and supplies payment IDs for refunds", async () => {
    expect(await (await webhook(request({ event: "unrelated" }))).json()).toMatchObject({ received: true, ignored: true });
    expect(mocks.rpc).not.toHaveBeenCalled();
    await webhook(request({ event: "refund.processed", payload: { refund: { entity: { id: "rf_a", payment_id: "pay_a", amount: 100 } } } }));
    expect(mocks.rpc).toHaveBeenCalledWith("apply_razorpay_payment_event", expect.objectContaining({
      p_gateway_order_id: null, p_gateway_payment_id: "pay_a", p_event_type: "refund.processed",
    }));
  });
});

describe("checkout gateway-initialization failure", () => {
  beforeEach(() => {
    mocks.rpc.mockImplementation(async (name: string) => name === "create_atomic_checkout"
      ? { data: { idempotent_replay: false, order_id: orderId, order_number: "ZLV-TEST", grand_total_inr: 100, payment_status: "created" }, error: null }
      : { data: null, error: null });
    mocks.gatewayCreate.mockRejectedValue(new Error("gateway down"));
  });
  const checkoutBody = { addressId: orderId, paymentMethod: "upi", idempotencyKey: "checkout-test" };
  it("uses one atomic compensation RPC instead of separate status and inventory writes", async () => {
    expect((await checkout(request(checkoutBody))).status).toBe(502);
    expect(mocks.rpc).toHaveBeenCalledWith("fail_checkout_payment_initialization", { p_order_id: orderId });
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("reports compensation failure rather than silently acknowledging cleanup", async () => {
    const original = mocks.rpc.getMockImplementation()!;
    mocks.rpc.mockImplementation(async (name: string, args: unknown) => name === "fail_checkout_payment_initialization"
      ? { data: null, error: { code: "08006" } } : original(name, args));
    const response = await checkout(request(checkoutBody));
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("5");
  });
});
