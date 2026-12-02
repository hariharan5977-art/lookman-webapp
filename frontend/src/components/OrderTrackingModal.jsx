import React, { useState, useEffect } from 'react';
import {
  X,
  Search,
  Package,
  CheckCircle2,
  Truck,
  Clock,
  Printer,
  AlertCircle,
} from 'lucide-react';
import { API_BASE } from '../api';
import { formatINR, printGstInvoice } from '../utils/ecommerce';

const STATUS_STEPS = [
  { key: 'confirmed', label: 'Order Confirmed' },
  { key: 'packed', label: 'Packed at Chennai HQ' },
  { key: 'shipped', label: 'In Transit' },
  { key: 'delivered', label: 'Delivered' },
];

export default function OrderTrackingModal({ isOpen, onClose, initialOrderId = '' }) {
  const [queryId, setQueryId] = useState(initialOrderId || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [activeOrder, setActiveOrder] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);

  const lookupOrder = async (rawId, localList = recentOrders) => {
    const clean = String(rawId || '').trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch(`${API_BASE}/orders/track/${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (res.ok && data.success && data.order) {
        setActiveOrder(data.order);
        setLoading(false);
        return;
      }
    } catch {
      // Fallback to local orders list
    }

    const localMatch = (localList || []).find((o) => String(o.id || '').toUpperCase() === clean);
    if (localMatch) {
      setActiveOrder(localMatch);
    } else {
      setActiveOrder(null);
      setErrorMsg(`No order found matching ID "${clean}". Please check your Order ID.`);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!isOpen) return;
    try {
      const saved = JSON.parse(localStorage.getItem('lookman_my_orders') || '[]');
      const list = Array.isArray(saved) ? saved : [];
      setRecentOrders(list);
      if (initialOrderId) {
        const cleanInit = String(initialOrderId).trim().toUpperCase();
        setQueryId(cleanInit);
        const immediateLocal = list.find((o) => String(o.id || '').toUpperCase() === cleanInit);
        if (immediateLocal) {
          setActiveOrder(immediateLocal);
        }
        lookupOrder(cleanInit, list);
      } else if (list.length > 0) {
        setActiveOrder(list[0]);
        setQueryId(list[0].id);
      }
    } catch {
      setRecentOrders([]);
    }
  }, [isOpen, initialOrderId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const handleSearch = (e) => {
    e.preventDefault();
    lookupOrder(queryId);
  };

  const currentStepIdx = activeOrder
    ? STATUS_STEPS.findIndex((s) => s.key === activeOrder.orderStatus)
    : -1;

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 overflow-y-auto">
      <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" onClick={onClose} />

      <div className="relative z-10 w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 bg-gradient-to-r from-[#101f46] to-[#1a2f66] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Package size={18} />
            <div>
              <h2 className="font-heading text-base font-bold text-white">
                Track Lookman Order &amp; GST Invoice
              </h2>
              <p className="text-[11px] text-slate-200">
                Real-time dispatch status from Chennai Central Warehouse
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order tracker"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={queryId}
                onChange={(e) => setQueryId(e.target.value.toUpperCase())}
                placeholder="Enter Order ID (e.g. LKM-20261202-A1B2C3)"
                className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-xs uppercase text-slate-800 focus:outline-none focus:border-[#ea0004]"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl text-white font-heading font-bold text-xs shadow-sm hover:opacity-95 cursor-pointer"
              style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
            >
              {loading ? 'Checking...' : 'Track'}
            </button>
          </form>

          {recentOrders.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-slate-400 font-semibold">Recent on this device:</span>
              {recentOrders.slice(0, 4).map((ro) => (
                <button
                  key={ro.id}
                  type="button"
                  onClick={() => {
                    setQueryId(ro.id);
                    lookupOrder(ro.id);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border cursor-pointer ${
                    activeOrder?.id === ro.id
                      ? 'bg-rose-50 border-[#ea0004] text-[#ea0004]'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {ro.id}
                </button>
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center gap-2 font-semibold">
              <AlertCircle size={15} className="text-[#ea0004] shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeOrder && (
            <div className="space-y-4 p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <div className="font-mono font-black text-sm text-[#101f46]">{activeOrder.id}</div>
                  <div className="text-[11px] text-slate-500">
                    Placed on{' '}
                    {activeOrder.createdAt
                      ? new Date(activeOrder.createdAt).toLocaleString('en-IN')
                      : 'Recently'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                      activeOrder.payment?.status === 'paid'
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    Payment: {activeOrder.payment?.status || 'pending'}
                  </span>
                  <button
                    type="button"
                    onClick={() => printGstInvoice(activeOrder)}
                    className="px-3 py-1 rounded-full bg-white border border-slate-300 hover:border-[#ea0004] text-[#101f46] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Printer size={12} />
                    <span>GST Invoice</span>
                  </button>
                </div>
              </div>

              {/* 4-Step Progress Bar */}
              {activeOrder.orderStatus === 'cancelled' ? (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-bold text-center">
                  This order was cancelled.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 py-1">
                  {STATUS_STEPS.map((st, idx) => {
                    const done = currentStepIdx >= idx;
                    return (
                      <div
                        key={st.key}
                        className={`p-2.5 rounded-xl border text-center ${
                          done
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-white border-slate-200 text-slate-400'
                        }`}
                      >
                        <div className="flex justify-center mb-1">
                          {done ? (
                            <CheckCircle2 size={16} className="text-emerald-600" />
                          ) : (
                            <Clock size={16} className="text-slate-300" />
                          )}
                        </div>
                        <div className="font-bold text-[11px] leading-tight">{st.label}</div>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeOrder.trackingNumber && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-center gap-2">
                  <Truck size={15} className="shrink-0" />
                  <span>
                    Courier: <strong>{activeOrder.courierName || 'Express Logistics'}</strong> • AWB / Tracking:{' '}
                    <strong className="font-mono">{activeOrder.trackingNumber}</strong>
                  </span>
                </div>
              )}

              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                {(activeOrder.items || []).map((it, i) => (
                  <div key={i} className="px-3.5 py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-[#101f46]">{it.name}</span>
                      <span className="ml-2 font-mono text-[10px] text-[#ea0004]">{it.productCode}</span>
                      <span className="ml-2 text-slate-500">× {it.quantity}</span>
                    </div>
                    <span className="font-bold text-slate-800">{formatINR(it.lineTotal)}</span>
                  </div>
                ))}
                <div className="px-3.5 py-2.5 flex items-center justify-between bg-slate-50/70 font-bold">
                  <span>Total (incl. 18% GST &amp; Shipping)</span>
                  <span className="text-[#ea0004] text-sm">
                    {formatINR(activeOrder.pricing?.grandTotal)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
