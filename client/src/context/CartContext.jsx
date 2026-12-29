import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const CART_KEY = 'nc_cart_v1';
const CartContext = createContext(null);

function loadInitialCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  // Cart stores snapshot for UI convenience only — backend ALWAYS recalculates prices & availability
  const [items, setItems] = useState(loadInitialCart);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
      // ignore storage errors
    }
  }, [items]);

  const addItem = useCallback((menuItem) => {
    if (!menuItem || menuItem.availability !== 'AVAILABLE') return;
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.menuItemId === menuItem._id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: Math.min(next[idx].quantity + 1, 20),
          price: menuItem.price,
          availability: menuItem.availability,
          availabilityVersion: menuItem.availabilityVersion,
        };
        return next;
      }
      return [
        ...prev,
        {
          menuItemId: menuItem._id,
          name: menuItem.name,
          price: menuItem.price,
          isVeg: menuItem.isVeg,
          imageUrl: menuItem.imageUrl || '',
          availability: menuItem.availability,
          availabilityVersion: menuItem.availabilityVersion || 1,
          quantity: 1,
        },
      ];
    });
  }, []);

  const decrementItem = useCallback((menuItemId) => {
    setItems((prev) => {
      const idx = prev.findIndex((i) => i.menuItemId === menuItemId);
      if (idx === -1) return prev;
      if (prev[idx].quantity <= 1) return prev.filter((i) => i.menuItemId !== menuItemId);
      const next = [...prev];
      next[idx] = { ...next[idx], quantity: next[idx].quantity - 1 };
      return next;
    });
  }, []);

  const removeItem = useCallback((menuItemId) => {
    setItems((prev) => prev.filter((i) => i.menuItemId !== menuItemId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  /**
   * Version-aware live availability sync.
   * Ensures stale socket events never overwrite newer server state.
   */
  const syncItemAvailability = useCallback(({ itemId, availability, availabilityVersion }) => {
    setItems((prev) =>
      prev.map((line) => {
        if (line.menuItemId !== itemId) return line;
        if (
          typeof availabilityVersion === 'number' &&
          typeof line.availabilityVersion === 'number' &&
          availabilityVersion < line.availabilityVersion
        ) {
          return line;
        }
        return { ...line, availability, availabilityVersion };
      })
    );
  }, []);

  const reconcileWithMenu = useCallback((menuItems) => {
    if (!Array.isArray(menuItems) || menuItems.length === 0) return;
    const map = new Map(menuItems.map((m) => [m._id, m]));
    setItems((prev) =>
      prev.map((line) => {
        const live = map.get(line.menuItemId);
        if (!live) return { ...line, availability: 'SOLD_OUT' };
        return {
          ...line,
          name: live.name,
          price: live.price,
          availability: live.availability,
          availabilityVersion: live.availabilityVersion,
        };
      })
    );
  }, []);

  const replaceWithOrderItems = useCallback((orderItems, liveMenuItems = []) => {
    const map = new Map(liveMenuItems.map((m) => [m._id, m]));
    const next = [];
    for (const line of orderItems) {
      const live = map.get(String(line.menuItemId));
      if (!live) continue;
      next.push({
        menuItemId: live._id,
        name: live.name,
        price: live.price,
        isVeg: live.isVeg,
        imageUrl: live.imageUrl || '',
        availability: live.availability,
        availabilityVersion: live.availabilityVersion,
        quantity: Math.min(line.quantity, 20),
      });
    }
    setItems(next);
  }, []);

  const summary = useMemo(() => {
    let totalCount = 0;
    let subtotal = 0;
    const unavailableLines = [];
    for (const line of items) {
      totalCount += line.quantity;
      subtotal += line.price * line.quantity;
      if (line.availability !== 'AVAILABLE') {
        unavailableLines.push(line);
      }
    }
    return {
      totalCount,
      subtotal: Math.round(subtotal * 100) / 100,
      hasUnavailable: unavailableLines.length > 0,
      unavailableLines,
    };
  }, [items]);

  const getQuantity = useCallback(
    (menuItemId) => items.find((i) => i.menuItemId === menuItemId)?.quantity || 0,
    [items]
  );

  return (
    <CartContext.Provider
      value={{
        items,
        ...summary,
        addItem,
        decrementItem,
        removeItem,
        clearCart,
        getQuantity,
        syncItemAvailability,
        reconcileWithMenu,
        replaceWithOrderItems,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
