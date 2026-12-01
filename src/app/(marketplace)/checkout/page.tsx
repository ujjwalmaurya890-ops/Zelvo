"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Banknote,
  CreditCard,
  MapPin,
  Plus,
  ShieldCheck,
  Smartphone,
  Tag,
} from "lucide-react";
import { useCart } from "@/components/cart/cart-provider";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { formatINR } from "@/lib/utils";

interface SavedAddress {
  id: string;
  label: string;
  recipient_name: string;
  address_line1: string;
  landmark: string | null;
  pin_code: string;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { items, subtotalInr, clearCart } = useCart();

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [showNewAddr, setShowNewAddr] = useState(false);
  const [newAddr, setNewAddr] = useState({
    recipientName: "",
    phone: "",
    addressLine1: "",
    landmark: "",
    pinCode: "302001",
  });

  const [couponCode, setCouponCode] = useState("");
  const [discountInr, setDiscountInr] = useState(0);
  const [couponMsg, setCouponMsg] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<
    "upi" | "card" | "netbanking" | "cod"
  >("upi");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/addresses")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { addresses?: SavedAddress[] } | null) => {
        const list = data?.addresses ?? [];
        setAddresses(list);
        if (list[0]) setSelectedAddressId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const merchantCount = new Set(items.map((i) => i.merchantId)).size;
  const gstInr = items.reduce(
    (sum, i) => sum + (i.priceInr * i.quantity * i.gstRatePct) / 100,
    0
  );
  const deliveryFeeInr = merchantCount * 25;
  const grandTotalInr = Math.max(
    0,
    subtotalInr + gstInr + deliveryFeeInr - discountInr
  );

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/addresses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newAddr,
        lat: 26.9124,
        lng: 75.7873,
      }),
    });
    const data = (await res.json()) as { address?: SavedAddress; error?: string };
    if (!res.ok || !data.address) {
      setError(data.error ?? "Unable to save address (sign in required)");
      return;
    }
    setAddresses((prev) => [data.address!, ...prev]);
    setSelectedAddressId(data.address.id);
    setShowNewAddr(false);
  };

  const handleApplyCoupon = async () => {
    setCouponMsg(null);
    const res = await fetch("/api/coupons/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: couponCode, subtotalInr }),
    });
    const data = (await res.json()) as {
      valid?: boolean;
      discountInr?: number;
      error?: string;
    };
    if (data.valid && data.discountInr !== undefined) {
      setDiscountInr(data.discountInr);
      setCouponMsg(`Saved ${formatINR(data.discountInr)}!`);
    } else {
      setDiscountInr(0);
      setCouponMsg(data.error ?? "Invalid coupon");
    }
  };

  const handlePlaceOrder = async () => {
    setError(null);
    if (!selectedAddressId) {
      setError("Please select or add a delivery address.");
      return;
    }
    if (items.length === 0) {
      setError("Your cart is empty.");
      return;
    }

    setSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          addressId: selectedAddressId,
          paymentMethod,
          couponCode: couponCode.trim() || undefined,
          idempotencyKey,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        order?: { id: string; order_number: string };
        razorpayOrder?: { id: string; amount: number; currency: string };
      };

      if (!res.ok || !data.order) {
        setError(data.error ?? "Checkout failed");
        return;
      }

      if (paymentMethod === "cod" || !data.razorpayOrder) {
        clearCart();
        router.push("/orders");
        return;
      }

      // Launch Razorpay Checkout if script is available
      const Rzp = (
        window as unknown as {
          Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
        }
      ).Razorpay;

      if (!Rzp) {
        setError(
          `Order ${data.order.order_number} created. Load Razorpay Checkout script to complete online payment.`
        );
        return;
      }

      const rzpInstance = new Rzp({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        amount: data.razorpayOrder.amount,
        currency: data.razorpayOrder.currency,
        name: "ZELVO",
        description: `Order ${data.order.order_number}`,
        order_id: data.razorpayOrder.id,
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/payments/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderId: data.order!.id,
              razorpayOrderId: resp.razorpay_order_id,
              razorpayPaymentId: resp.razorpay_payment_id,
              razorpaySignature: resp.razorpay_signature,
            }),
          });
          if (verifyRes.ok) {
            clearCart();
            router.push("/orders");
          } else {
            const verification = await verifyRes.json().catch(() => null) as { error?: string } | null;
            setError(verification?.error ?? "Payment verification is pending. Check your order before paying again.");
          }
        },
      });
      rzpInstance.open();
    } finally {
      setSubmitting(false);
    }
  };

  const methods = [
    { id: "upi" as const, label: "UPI (GPay, PhonePe, Paytm)", icon: Smartphone },
    { id: "card" as const, label: "Credit / Debit Card", icon: CreditCard },
    { id: "netbanking" as const, label: "Net Banking (Indian Banks)", icon: ShieldCheck },
    { id: "cod" as const, label: "Cash on Delivery (where eligible)", icon: Banknote },
  ];

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to ZELVO
        </Link>

        <GlassPanel radius="xl" className="p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight">
              Multi-Merchant Checkout
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              Atomic inventory reservation, GST-aware billing, and server-verified Razorpay payments.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-400">
              {error}
            </div>
          )}

          {/* Address Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[#64DDB2]" />
                Delivery Address
              </h2>
              <button
                type="button"
                onClick={() => setShowNewAddr((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5795FF]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Address
              </button>
            </div>

            {addresses.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {addresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => setSelectedAddressId(addr.id)}
                    className={`rounded-2xl border p-3 text-left text-xs transition-all ${
                      selectedAddressId === addr.id
                        ? "border-[#64DDB2] bg-[#64DDB2]/10"
                        : "border-[var(--border-subtle)]"
                    }`}
                  >
                    <p className="font-semibold">{addr.label} • {addr.recipient_name}</p>
                    <p className="text-[var(--text-secondary)] truncate">
                      {addr.address_line1} ({addr.pin_code})
                    </p>
                  </button>
                ))}
              </div>
            )}

            {showNewAddr && (
              <form
                onSubmit={handleSaveAddress}
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-2xl border border-[var(--border-subtle)] p-4 text-xs"
              >
                <input
                  required
                  placeholder="Recipient Name"
                  value={newAddr.recipientName}
                  onChange={(e) =>
                    setNewAddr({ ...newAddr, recipientName: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
                />
                <input
                  required
                  placeholder="10-digit Mobile (+91)"
                  value={newAddr.phone}
                  onChange={(e) =>
                    setNewAddr({ ...newAddr, phone: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
                />
                <input
                  required
                  placeholder="House / Street / Colony"
                  value={newAddr.addressLine1}
                  onChange={(e) =>
                    setNewAddr({ ...newAddr, addressLine1: e.target.value })
                  }
                  className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
                />
                <input
                  placeholder="Landmark (e.g., Near Statue Circle)"
                  value={newAddr.landmark}
                  onChange={(e) =>
                    setNewAddr({ ...newAddr, landmark: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
                />
                <input
                  required
                  placeholder="6-digit PIN Code"
                  value={newAddr.pinCode}
                  onChange={(e) =>
                    setNewAddr({ ...newAddr, pinCode: e.target.value })
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 rounded-xl bg-[#5795FF] py-2 font-semibold text-white"
                >
                  Save Jaipur Address
                </button>
              </form>
            )}
          </div>

          {/* Coupon */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs">
              <Tag className="h-3.5 w-3.5 text-[#A99BFF]" />
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                placeholder="Coupon code (optional)"
                className="w-full bg-transparent focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={handleApplyCoupon}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium hover:border-[#5795FF]"
            >
              Apply
            </button>
            {couponMsg && (
              <span className="text-xs text-[#64DDB2]">{couponMsg}</span>
            )}
          </div>

          {/* Bill Breakdown */}
          <div className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Items Subtotal ({items.length})</span>
              <span>{formatINR(subtotalInr)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">GST</span>
              <span>{formatINR(gstInr)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">
                Delivery Fee ({merchantCount} merchant{merchantCount === 1 ? "" : "s"})
              </span>
              <span>{formatINR(deliveryFeeInr)}</span>
            </div>
            {discountInr > 0 && (
              <div className="flex justify-between text-[#64DDB2]">
                <span>Coupon Discount</span>
                <span>-{formatINR(discountInr)}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[var(--border-subtle)] text-sm font-bold">
              <span>Grand Total</span>
              <span className="text-[#64DDB2]">{formatINR(grandTotalInr)}</span>
            </div>
          </div>

          {/* Payment Method */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Select Payment Method</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {methods.map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`flex items-center gap-3 rounded-2xl border p-4 text-left text-xs font-medium transition-all ${
                      active
                        ? "border-[#5795FF] bg-[#5795FF]/15 text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] hover:border-[#5795FF]/40"
                    }`}
                  >
                    <Icon className="h-4 w-4 text-[#64DDB2] shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={submitting || items.length === 0}
            onClick={handlePlaceOrder}
            className="w-full rounded-2xl bg-[#5795FF] py-3 text-sm font-semibold text-white hover:bg-[#4785EE] disabled:opacity-50 transition-colors"
          >
            {submitting
              ? "Processing..."
              : `Place Order • ${formatINR(grandTotalInr)}`}
          </button>
        </GlassPanel>
      </div>
    </div>
  );
}
