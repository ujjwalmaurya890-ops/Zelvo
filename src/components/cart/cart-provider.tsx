"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

export interface CartItem {
  variantId: string;
  merchantId: string;
  merchantName: string;
  productName: string;
  variantName: string;
  priceInr: number;
  gstRatePct: number;
  quantity: number;
}

interface CartContextValue {
  items: CartItem[];
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  addItem: (item: Omit<CartItem, "quantity">) => void;
  updateQty: (variantId: string, delta: number) => void;
  clearCart: () => void;
  totalItems: number;
  subtotalInr: number;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("zelvo_cart");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setItems(parsed);
        }
      } catch {
        // Ignore malformed local storage
      }
    }
    hydratedRef.current = true;

    fetch("/api/cart")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { items?: CartItem[] } | null) => {
        if (data?.items && data.items.length > 0) {
          setItems(data.items);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    window.localStorage.setItem("zelvo_cart", JSON.stringify(items));
  }, [items]);

  const syncServerItem = (
    merchantId: string,
    variantId: string,
    quantity: number
  ) => {
    fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ merchantId, variantId, quantity }),
    }).catch(() => {});
  };

  const addItem = (item: Omit<CartItem, "quantity">) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.variantId === item.variantId);
      let nextQty = 1;
      let next: CartItem[];
      if (idx >= 0) {
        nextQty = prev[idx].quantity + 1;
        next = [...prev];
        next[idx] = { ...next[idx], quantity: nextQty };
      } else {
        next = [...prev, { ...item, quantity: 1 }];
      }
      syncServerItem(item.merchantId, item.variantId, nextQty);
      return next;
    });
    setIsOpen(true);
  };

  const updateQty = (variantId: string, delta: number) => {
    setItems((prev) =>
      prev
        .map((i) => {
          if (i.variantId !== variantId) return i;
          const nextQty = Math.max(0, i.quantity + delta);
          syncServerItem(i.merchantId, i.variantId, nextQty);
          return { ...i, quantity: nextQty };
        })
        .filter((i) => i.quantity > 0)
    );
  };

  const clearCart = () => {
    setItems([]);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("zelvo_cart");
    }
  };

  const totalItems = items.reduce((acc, i) => acc + i.quantity, 0);
  const subtotalInr = items.reduce(
    (acc, i) => acc + i.priceInr * i.quantity,
    0
  );

  return (
    <CartContext.Provider
      value={{
        items,
        isOpen,
        setIsOpen,
        addItem,
        updateQty,
        clearCart,
        totalItems,
        subtotalInr,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
