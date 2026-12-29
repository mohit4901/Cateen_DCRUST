import React from 'react';
import { Clock, Minus, Plus, Utensils } from 'lucide-react';
import { VegBadge, Badge } from './ui/index.jsx';
import { useCart } from '../context/CartContext.jsx';
import { formatINR } from '../utils/format.js';
import { resolveAssetUrl } from '../services/api.js';

export function MenuItemCard({ item, compact = false, disabledReason = null }) {
  const { addItem, decrementItem, getQuantity } = useCart();
  const qty = getQuantity(item._id);
  const isAvailable = item.availability === 'AVAILABLE';
  const isSoldOut = item.availability === 'SOLD_OUT';
  const imgSrc = resolveAssetUrl(item.imageUrl);

  return (
    <div
      className={`group flex gap-3.5 rounded-2xl border bg-white p-3.5 transition-all ${
        isAvailable
          ? 'border-[#EFEFEF] hover:border-brand-200 hover:shadow-card'
          : 'border-[#F0F0F0] bg-[#FAFAFA] opacity-80'
      } ${compact ? 'min-w-[225px] max-w-[245px] flex-col gap-2.5 shadow-card' : ''}`}
    >
      {/* Dish Content (Zomato puts text left, photo + ADD button right on list cards) */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <VegBadge isVeg={item.isVeg} />
            {item.isPopular && isAvailable && (
              <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-600">
                Bestseller
              </span>
            )}
            {compact && !isAvailable && (
              <Badge tone="rose" className="ml-auto shrink-0 text-[10px] px-1.5 py-0">
                {isSoldOut ? 'Sold Out' : 'Paused'}
              </Badge>
            )}
          </div>

          <h3 className="mt-1.5 text-[15px] font-bold leading-snug text-[#1C1C1C]">
            {item.name}
          </h3>

          <p className="mt-0.5 text-[15px] font-extrabold text-[#1C1C1C]">
            {formatINR(item.price)}
          </p>

          {item.recommendationReason && (
            <p className="mt-1 inline-block rounded-md bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold text-brand-600">
              {item.recommendationReason}
            </p>
          )}

          {!compact && item.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#696969]">
              {item.description}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="flex items-center gap-1 text-[11px] font-medium text-[#7A7A7A]">
            <Clock className="h-3 w-3" />
            {item.prepTimeMinutes} mins
          </span>

          {compact && (
            <AddControl
              item={item}
              qty={qty}
              isAvailable={isAvailable}
              isSoldOut={isSoldOut}
              disabledReason={disabledReason}
              addItem={addItem}
              decrementItem={decrementItem}
            />
          )}
        </div>
      </div>

      {/* Right-side thumbnail + Zomato-style overlapping ADD button */}
      {!compact && (
        <div className="relative flex w-28 shrink-0 flex-col items-center">
          <div className="relative h-24 w-28 overflow-hidden rounded-2xl bg-[#F8F8F8]">
            {imgSrc ? (
              <img
                src={imgSrc}
                alt={item.name}
                loading="lazy"
                className={`h-full w-full object-cover ${!isAvailable ? 'grayscale opacity-50' : ''}`}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-50 to-[#F9F9F9] text-brand-400">
                <Utensils className="h-7 w-7" />
              </div>
            )}
            {!isAvailable && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[10px] font-extrabold uppercase tracking-wider text-white">
                {isSoldOut ? 'Sold Out' : 'Paused'}
              </span>
            )}
          </div>

          <div className="-mt-4 z-10">
            <AddControl
              item={item}
              qty={qty}
              isAvailable={isAvailable}
              isSoldOut={isSoldOut}
              disabledReason={disabledReason}
              addItem={addItem}
              decrementItem={decrementItem}
              elevated
            />
          </div>
        </div>
      )}
    </div>
  );
}

function AddControl({
  item,
  qty,
  isAvailable,
  isSoldOut,
  disabledReason,
  addItem,
  decrementItem,
  elevated = false,
}) {
  if (!isAvailable) {
    return (
      <button
        type="button"
        disabled
        className={`h-8 cursor-not-allowed rounded-lg border border-[#E0E0E0] bg-[#F5F5F5] px-3 text-[11px] font-bold uppercase text-[#888888] ${
          elevated ? 'shadow-sm' : ''
        }`}
      >
        {isSoldOut ? 'Out' : 'Paused'}
      </button>
    );
  }

  if (qty > 0) {
    return (
      <div
        className={`inline-flex h-8 items-center rounded-lg bg-brand-500 text-white ${
          elevated ? 'shadow-md' : 'shadow-sm'
        }`}
      >
        <button
          type="button"
          onClick={() => decrementItem(item._id)}
          aria-label={`Remove one ${item.name}`}
          className="flex h-8 w-7 items-center justify-center rounded-l-lg hover:bg-brand-600"
        >
          <Minus className="h-3.5 w-3.5 stroke-[2.75]" />
        </button>
        <span className="min-w-5 text-center text-xs font-extrabold">{qty}</span>
        <button
          type="button"
          onClick={() => addItem(item)}
          aria-label={`Add one more ${item.name}`}
          className="flex h-8 w-7 items-center justify-center rounded-r-lg hover:bg-brand-600"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.75]" />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => addItem(item)}
      disabled={Boolean(disabledReason)}
      title={disabledReason || `Add ${item.name} to cart`}
      className={`inline-flex h-8 min-w-[78px] items-center justify-center gap-1 rounded-lg border border-brand-500 bg-white px-3 text-xs font-extrabold uppercase tracking-wide text-brand-500 transition-colors hover:bg-brand-50 disabled:opacity-45 ${
        elevated ? 'shadow-md' : ''
      }`}
    >
      ADD
      <Plus className="h-3 w-3 stroke-[3]" />
    </button>
  );
}
