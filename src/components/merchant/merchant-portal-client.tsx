"use client";

import React, { useState } from "react";
import { Plus, Sparkles } from "lucide-react";

interface MerchantOrderRow {
  id: string;
  status: string;
  subtotal_inr: number;
  created_at: string;
}

export function MerchantPortalClient({
  merchantId,
  initialOrders,
}: {
  merchantId: string;
  initialOrders: MerchantOrderRow[];
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("20");
  const [msg, setMsg] = useState<string | null>(null);
  const [insights, setInsights] = useState<string | null>(null);

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/merchant/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchantId,
        name,
        sku,
        mrpInr: Number(price),
        sellingPriceInr: Number(price),
        stockQty: Number(stock),
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (res.ok) {
      setName("");
      setSku("");
      setPrice("");
      setMsg("Product added to live catalogue.");
    } else {
      setMsg(data.error ?? "Failed to add product.");
    }
  };

  const updateOrderStatus = async (orderId: string, nextStatus: string) => {
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nextStatus }),
    });
    if (res.ok) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o))
      );
    }
  };

  const loadAiInsights = async () => {
    const res = await fetch("/api/ai/merchant-insights");
    const data = (await res.json()) as { insights?: string; error?: string };
    setInsights(data.insights ?? data.error ?? "No insights available.");
  };

  return (
    <div className="space-y-6 pt-4 border-t border-[var(--border-subtle)]">
      {msg && (
        <div className="rounded-xl border border-[#64DDB2]/40 bg-[#64DDB2]/10 p-3 text-xs text-[#64DDB2]">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleAddProduct}
          className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-3 text-xs"
        >
          <h2 className="text-sm font-semibold flex items-center gap-1.5">
            <Plus className="h-4 w-4 text-[#5795FF]" />
            Add Product
          </h2>
          <input
            required
            placeholder="Product Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              required
              placeholder="SKU"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
            />
            <input
              required
              type="number"
              min="1"
              placeholder="Price (INR)"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
            />
            <input
              required
              type="number"
              min="0"
              placeholder="Stock"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#5795FF] px-4 py-2 font-semibold text-white hover:bg-[#4785EE]"
          >
            Save Product
          </button>
        </form>

        <div className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Merchant Orders</h2>
            <button
              type="button"
              onClick={loadAiInsights}
              className="inline-flex items-center gap-1 rounded-full bg-[#A99BFF]/20 px-3 py-1 text-[11px] font-medium text-[#A99BFF]"
            >
              <Sparkles className="h-3 w-3" />
              AI Insights
            </button>
          </div>

          {insights && (
            <div className="rounded-xl bg-[var(--bg-primary)]/60 p-3 whitespace-pre-wrap text-[11px]">
              {insights}
            </div>
          )}

          {orders.length === 0 ? (
            <p className="text-[var(--text-secondary)]">No orders received yet.</p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {orders.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-2.5"
                >
                  <div>
                    <span className="font-semibold capitalize">
                      {o.status.replace(/_/g, " ")}
                    </span>
                    <span className="ml-2 text-[var(--text-secondary)]">
                      ₹{o.subtotal_inr}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    {o.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(o.id, "confirmed")}
                        className="rounded-lg bg-[#64DDB2] px-2.5 py-1 text-[11px] font-semibold text-[#10131C]"
                      >
                        Confirm
                      </button>
                    )}
                    {o.status === "confirmed" && (
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(o.id, "preparing")}
                        className="rounded-lg bg-[#5795FF] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Prepare
                      </button>
                    )}
                    {o.status === "preparing" && (
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(o.id, "ready_for_pickup")}
                        className="rounded-lg bg-[#A99BFF] px-2.5 py-1 text-[11px] font-semibold text-[#10131C]"
                      >
                        Ready
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
