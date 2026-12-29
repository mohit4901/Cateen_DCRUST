import { describe, it, expect } from 'vitest';
import React from 'react';
import { render, screen, act } from '@testing-library/react';
import { CartProvider, useCart } from './context/CartContext.jsx';

function CartHarness() {
  const { items, addItem, syncItemAvailability, hasUnavailable } = useCart();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          addItem({
            _id: 'item1',
            name: 'Chowmein Roll',
            price: 60,
            isVeg: true,
            availability: 'AVAILABLE',
            availabilityVersion: 2,
          })
        }
      >
        add
      </button>
      <button
        type="button"
        onClick={() =>
          syncItemAvailability({ itemId: 'item1', availability: 'SOLD_OUT', availabilityVersion: 1 })
        }
      >
        stale
      </button>
      <button
        type="button"
        onClick={() =>
          syncItemAvailability({ itemId: 'item1', availability: 'SOLD_OUT', availabilityVersion: 3 })
        }
      >
        fresh
      </button>
      <div data-testid="state">{`${items.length}:${hasUnavailable}`}</div>
    </div>
  );
}

describe('CartContext version-aware live availability sync', () => {
  it('ignores stale socket availability updates and applies newer versions', () => {
    render(
      <CartProvider>
        <CartHarness />
      </CartProvider>
    );

    act(() => screen.getByText('add').click());
    expect(screen.getByTestId('state').textContent).toBe('1:false');

    // Stale version (1 < 2) must NOT overwrite AVAILABLE
    act(() => screen.getByText('stale').click());
    expect(screen.getByTestId('state').textContent).toBe('1:false');

    // Newer version (3 > 2) MUST flag unavailable in cart immediately
    act(() => screen.getByText('fresh').click());
    expect(screen.getByTestId('state').textContent).toBe('1:true');
  });
});
