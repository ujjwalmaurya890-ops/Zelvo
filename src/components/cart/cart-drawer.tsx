"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCart } from "@/components/cart/cart-provider";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { formatINR } from "@/lib/utils";

export function CartDrawer() {
  const { items, isOpen, setIsOpen, updateQty, subtotalInr, totalItems } =
    useCart();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, setIsOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
        >
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-md p-3"
          >
            <GlassPanel
              radius="xl"
              className="flex h-full flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
                <div className="flex items-center gap-2 font-display font-semibold text-sm">
                  <ShoppingBag className="h-4 w-4 text-[var(--accent-secondary)]" />
                  <span>Your Cart ({totalItems})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close cart"
                  className="rounded-full p-1 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {items.length === 0 ? (
                  <div className="py-16 text-center space-y-2">
                    <ShoppingBag className="mx-auto h-8 w-8 text-[var(--text-secondary)]" />
                    <p className="text-sm font-medium">Your cart is empty</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Add items from verified Jaipur stores to start a multi-merchant checkout.
                    </p>
                  </div>
                ) : (
                  items.map((item) => (
                    <div
                      key={item.variantId}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] text-[var(--accent-primary)] font-medium truncate">
                          {item.merchantName}
                        </p>
                        <p className="text-sm font-semibold truncate">
                          {item.productName}
                        </p>
                        <p className="font-mono-tabular text-xs text-[var(--text-secondary)]">
                          {item.variantName} • {formatINR(item.priceInr)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateQty(item.variantId, -1)}
                          aria-label="Decrease quantity"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="font-mono-tabular w-6 text-center text-xs font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.variantId, 1)}
                          aria-label="Increase quantity"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {items.length > 0 && (
                <div className="border-t border-[var(--border-subtle)] p-5 space-y-3">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span>Subtotal</span>
                    <span className="font-mono-tabular text-[var(--accent-secondary)]">
                      {formatINR(subtotalInr)}
                    </span>
                  </div>
                  <Link
                    href="/checkout"
                    onClick={() => setIsOpen(false)}
                    className="block w-full rounded-2xl bg-[var(--accent-primary)] py-3 text-center text-sm font-semibold text-white hover:opacity-95 transition-opacity"
                  >
                    Proceed to Checkout
                  </Link>
                </div>
              )}
            </GlassPanel>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
