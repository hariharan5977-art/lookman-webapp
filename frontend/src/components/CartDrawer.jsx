import React from 'react';
import {
  ShoppingCart,
  X,
  Plus,
  Minus,
  Trash2,
  ShieldCheck,
  Truck,
  ArrowRight,
  Package,
} from 'lucide-react';
import {
  formatINR,
  resolveProductPrice,
  calculateOrderTotals,
  FREE_SHIPPING_THRESHOLD,
} from '../utils/ecommerce';
import { resolveProductCode, resolveProductName } from '../utils/productUtils';

export default function CartDrawer({
  isOpen,
  onClose,
  cartItems = [],
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onProceedCheckout,
  onOpenOrderTracking,
}) {
  if (!isOpen) return null;

  const totals = calculateOrderTotals(cartItems);
  const totalUnits = cartItems.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0);
  const freeShipProgress = Math.min(100, Math.round((totals.subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  return (
    <div className="fixed inset-0 z-[130] flex justify-end">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
      />

      {/* Slide-over panel */}
      <aside
        aria-label="Shopping Cart"
        className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-slate-200 animate-in slide-in-from-right duration-200"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-[#101f46] to-[#1a2f66] text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <ShoppingCart size={18} />
            </div>
            <div>
              <h2 className="font-heading text-base font-bold leading-tight text-white">
                Your Cart ({totalUnits})
              </h2>
              <p className="text-[11px] text-slate-200">
                Direct Lookman Storefront • Official GST Invoice
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Free Shipping Banner */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200/80">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="flex items-center gap-1.5 font-semibold text-slate-700">
              <Truck size={14} className="text-[#ea0004]" />
              {totals.remainingForFreeShipping === 0 && totals.subtotal > 0 ? (
                <span className="text-emerald-700 font-bold">
                  Unlocked FREE Insured Pan-India Shipping!
                </span>
              ) : (
                <span>
                  Add <strong className="text-[#ea0004]">{formatINR(totals.remainingForFreeShipping || FREE_SHIPPING_THRESHOLD)}</strong> more for <strong>FREE Shipping</strong>
                </span>
              )}
            </span>
            <span className="text-[10px] font-bold text-slate-400">{freeShipProgress}%</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${freeShipProgress}%`,
                background:
                  totals.remainingForFreeShipping === 0 && totals.subtotal > 0
                    ? '#10b981'
                    : 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)',
              }}
            />
          </div>
        </div>

        {/* Cart Items List */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 custom-red-scrollbar">
          {cartItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 text-[#ea0004] flex items-center justify-center mb-3 border border-rose-100">
                <ShoppingCart size={28} />
              </div>
              <h3 className="font-heading text-base font-bold text-[#101f46] mb-1">
                Your cart is empty
              </h3>
              <p className="text-xs text-slate-500 max-w-xs mb-5">
                Browse Lookman CCTV cameras, NVRs, and surveillance hardware to buy directly online.
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5 w-full justify-center">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-full text-xs font-heading font-bold text-white shadow-sm cursor-pointer"
                  style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
                >
                  Browse Products
                </button>
                {onOpenOrderTracking && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenOrderTracking();
                    }}
                    className="px-4 py-2.5 rounded-full text-xs font-heading font-bold text-[#101f46] bg-slate-100 hover:bg-slate-200 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Package size={13} />
                    <span>Track My Order</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-[11px] text-slate-500 pb-1">
                <span>{cartItems.length} model(s) selected</span>
                <button
                  type="button"
                  onClick={onClearCart}
                  className="text-rose-600 hover:underline font-semibold cursor-pointer"
                >
                  Clear Cart
                </button>
              </div>

              {cartItems.map((item) => {
                const unitPrice = resolveProductPrice(item);
                const qty = Math.max(1, Number(item.quantity) || 1);
                const code = resolveProductCode(item);
                const name = resolveProductName(item);

                return (
                  <div
                    key={item.id || code}
                    className="p-3 rounded-2xl border border-slate-200/90 bg-white shadow-2xs flex items-center gap-3"
                  >
                    <div className="w-16 h-16 rounded-xl bg-slate-50 border border-slate-100 p-1.5 flex items-center justify-center shrink-0">
                      <img
                        src={item.image || '/color_on_bullet_hd.png'}
                        alt={code}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] font-mono font-bold text-[#ea0004] truncate">
                        {code}
                      </div>
                      <h4 className="font-heading text-xs font-bold text-[#101f46] line-clamp-1">
                        {name}
                      </h4>
                      <div className="text-xs font-bold text-slate-800 mt-0.5">
                        {formatINR(unitPrice)}{' '}
                        <span className="text-[10px] font-normal text-slate-400">/ unit</span>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id || code, qty - 1)}
                            aria-label="Decrease quantity"
                            className="w-7 h-7 flex items-center justify-center text-slate-600 hover:text-[#ea0004] cursor-pointer"
                          >
                            <Minus size={12} />
                          </button>
                          <span className="px-2.5 text-xs font-bold text-[#101f46] min-w-[26px] text-center">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id || code, qty + 1)}
                            aria-label="Increase quantity"
                            className="w-7 h-7 flex items-center justify-center text-slate-600 hover:text-[#ea0004] cursor-pointer"
                          >
                            <Plus size={12} />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-[#101f46]">
                            {formatINR(unitPrice * qty)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.id || code)}
                            aria-label={`Remove ${name}`}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer Totals & Checkout CTA */}
        {cartItems.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50/90 px-5 py-4 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal (Excl. GST)</span>
                <span className="font-semibold text-slate-800">{formatINR(totals.subtotal)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>GST (18% Tax Invoice)</span>
                <span className="font-semibold text-slate-800">{formatINR(totals.gstAmount)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Insured Pan-India Shipping</span>
                <span className="font-semibold text-emerald-700">
                  {totals.shipping === 0 ? 'FREE' : formatINR(totals.shipping)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm">
                <span className="font-heading font-bold text-[#101f46]">Total Payable</span>
                <span className="font-heading font-black text-base text-[#ea0004]">
                  {formatINR(totals.grandTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onProceedCheckout}
              className="w-full py-3.5 px-5 rounded-full text-white font-heading font-bold text-xs sm:text-sm shadow-md hover:shadow-lg hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
            >
              <span>Proceed to Secure Checkout</span>
              <ArrowRight size={15} />
            </button>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck size={13} className="text-emerald-600" />
                Razorpay UPI • Cards • NetBanking
              </span>
              {onOpenOrderTracking && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOrderTracking();
                  }}
                  className="font-semibold text-[#101f46] hover:text-[#ea0004] underline cursor-pointer"
                >
                  Track Order
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
