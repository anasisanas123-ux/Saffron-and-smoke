"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CartLine {
  itemId: string;
  name: string;
  price: number;
  quantity: number;
  note: string;
  image?: string | null;
}

interface CartState {
  tableToken: string | null;
  lines: CartLine[];
  setTable: (token: string) => void;
  add: (line: Omit<CartLine, "quantity" | "note">, qty?: number, note?: string) => void;
  setQty: (itemId: string, qty: number) => void;
  setNote: (itemId: string, note: string) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      tableToken: null,
      lines: [],
      setTable: (token) => set({ tableToken: token }),
      add: (line, qty = 1, note = "") =>
        set((s) => {
          const existing = s.lines.find((l) => l.itemId === line.itemId);
          if (existing) {
            return {
              lines: s.lines.map((l) =>
                l.itemId === line.itemId ? { ...l, quantity: Math.min(50, l.quantity + qty), note: note || l.note } : l,
              ),
            };
          }
          return { lines: [...s.lines, { ...line, quantity: qty, note }] };
        }),
      setQty: (itemId, qty) =>
        set((s) => ({
          lines: qty <= 0 ? s.lines.filter((l) => l.itemId !== itemId) : s.lines.map((l) => (l.itemId === itemId ? { ...l, quantity: qty } : l)),
        })),
      setNote: (itemId, note) => set((s) => ({ lines: s.lines.map((l) => (l.itemId === itemId ? { ...l, note } : l)) })),
      clear: () => set({ lines: [] }),
    }),
    { name: "restaurant-cart" },
  ),
);

export const cartTotal = (lines: CartLine[]) => lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
export const cartCount = (lines: CartLine[]) => lines.reduce((sum, l) => sum + l.quantity, 0);
