import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  calculateHaversineMetres,
  formatDistanceKm,
  formatINR,
  isValidIndianMobile,
  isValidIndianPinCode,
} from "../../src/lib/utils";
import {
  calculateGstAmount,
  canTransitionOrderStatus,
} from "../../src/lib/orders/state-machine";
import {
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "../../src/lib/payments/razorpay";
import { checkRateLimit } from "../../src/lib/security/rate-limit";

describe("ZELVO Indian Utilities & Formatting", () => {
  it("formats INR using Indian numbering system", () => {
    expect(formatINR(124500)).toContain("1,24,500");
  });

  it("validates Indian mobile numbers and Jaipur PIN codes", () => {
    expect(isValidIndianMobile("9829012345")).toBe(true);
    expect(isValidIndianMobile("+91 9829012345")).toBe(true);
    expect(isValidIndianMobile("1234567890")).toBe(false);
    expect(isValidIndianPinCode("302001")).toBe(true);
    expect(isValidIndianPinCode("002001")).toBe(false);
  });

  it("formats distances and computes Haversine metres accurately", () => {
    expect(formatDistanceKm(450)).toBe("450 m");
    expect(formatDistanceKm(2400)).toBe("2.4 km");
    const dist = calculateHaversineMetres(
      { lat: 26.9068, lng: 75.7988 },
      { lat: 26.9167, lng: 75.8124 }
    );
    expect(dist).toBeGreaterThan(1000);
    expect(dist).toBeLessThan(3000);
  });
});

describe("Order Lifecycle State Machine & GST", () => {
  it("enforces valid transitions and blocks invalid jumps", () => {
    expect(canTransitionOrderStatus("pending", "confirmed")).toBe(true);
    expect(canTransitionOrderStatus("pending", "delivered")).toBe(false);
    expect(canTransitionOrderStatus("out_for_delivery", "delivered")).toBe(true);
  });

  it("calculates GST accurately", () => {
    expect(calculateGstAmount(1000, 18)).toBe(180);
    expect(calculateGstAmount(249, 5)).toBe(12.45);
  });
});

describe("Razorpay Signature & Webhook Verification", () => {
  it("verifies valid HMAC-SHA256 payment signatures and rejects tampered ones", () => {
    process.env.RAZORPAY_KEY_SECRET = "test_secret_123";
    const orderId = "order_jaipur_001";
    const paymentId = "pay_jaipur_001";
    const validSig = crypto
      .createHmac("sha256", "test_secret_123")
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: validSig,
      })
    ).toBe(true);

    expect(
      verifyRazorpayPaymentSignature({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: "tampered_signature",
      })
    ).toBe(false);
  });

  it("verifies Razorpay webhook signatures and rejects missing/bad signatures", () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = "whsec_test_999";
    const payload = JSON.stringify({ event: "payment.captured" });
    const sig = crypto
      .createHmac("sha256", "whsec_test_999")
      .update(payload)
      .digest("hex");

    expect(verifyRazorpayWebhookSignature(payload, sig)).toBe(true);
    expect(verifyRazorpayWebhookSignature(payload, "bad_sig")).toBe(false);
    expect(verifyRazorpayWebhookSignature(payload, null)).toBe(false);
  });
});

describe("Security Rate Limiter", () => {
  it("allows requests within quota and blocks excess requests", async () => {
    const key = `test-rl-${Date.now()}`;
    const r1 = await checkRateLimit(key, 2, 60);
    const r2 = await checkRateLimit(key, 2, 60);
    const r3 = await checkRateLimit(key, 2, 60);

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
  });
});
