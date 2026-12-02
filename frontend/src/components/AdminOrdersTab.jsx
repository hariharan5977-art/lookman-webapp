import React, { useState, useMemo } from 'react';
import {
  ShoppingCart,
  Search,
  RefreshCw,
  Printer,
  Truck,
  Trash2,
  CheckCircle2,
  Clock,
  IndianRupee,
} from 'lucide-react';
import { API_BASE } from '../api';
import { formatINR, printGstInvoice } from '../utils/ecommerce';

const ORDER_STATUS_OPTIONS = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'packed', label: 'Packed at HQ' },
  { value: 'shipped', label: 'Shipped / In Transit' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function AdminOrdersTab({ orders = [], onRefresh }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [savingOrderId, setSavingOrderId] = useState('');
  const [trackingDrafts, setTrackingDrafts] = useState({});

  const stats = useMemo(() => {
    const paidOrders = orders.filter((o) => o.payment?.status === 'paid');
    const paidRevenue = paidOrders.reduce((sum, o) => sum + (Number(o.pricing?.grandTotal) || 0), 0);
    const delivered = orders.filter((o) => o.orderStatus === 'delivered').length;
    return {
      total: orders.length,
      paidCount: paidOrders.length,
      paidRevenue,
      delivered,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter === 'paid' && o.payment?.status !== 'paid') return false;
      if (statusFilter === 'unpaid' && o.payment?.status === 'paid') return false;
      if (
        !['all', 'paid', 'unpaid'].includes(statusFilter) &&
        o.orderStatus !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(o.id || '').toLowerCase().includes(q) ||
        String(o.customer?.name || '').toLowerCase().includes(q) ||
        String(o.customer?.phone || '').toLowerCase().includes(q) ||
        String(o.customer?.email || '').toLowerCase().includes(q) ||
        String(o.payment?.razorpayPaymentId || '').toLowerCase().includes(q)
      );
    });
  }, [orders, searchQuery, statusFilter]);

  const updateLocalOrderMirror = (orderId, patch) => {
    try {
      const saved = JSON.parse(localStorage.getItem('lookman_my_orders') || '[]');
      const next = saved.map((o) => (o.id === orderId ? { ...o, ...patch } : o));
      localStorage.setItem('lookman_my_orders', JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const handleUpdateOrder = async (order, nextStatus) => {
    const draft = trackingDrafts[order.id] || {};
    const courierName = draft.courierName !== undefined ? draft.courierName : (order.courierName || '');
    const trackingNumber = draft.trackingNumber !== undefined ? draft.trackingNumber : (order.trackingNumber || '');
    const orderStatus = nextStatus || order.orderStatus;

    setSavingOrderId(order.id);
    try {
      await fetch(`${API_BASE}/orders/${encodeURIComponent(order.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderStatus, courierName, trackingNumber }),
      });
    } catch {
      // Offline fallback
    }
    updateLocalOrderMirror(order.id, { orderStatus, courierName, trackingNumber });
    setSavingOrderId('');
    if (onRefresh) onRefresh();
  };

  const handleDeleteOrder = async (orderId) => {
    setSavingOrderId(orderId);
    try {
      await fetch(`${API_BASE}/orders/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
    } catch {
      // Offline fallback
    }
    try {
      const saved = JSON.parse(localStorage.getItem('lookman_my_orders') || '[]');
      localStorage.setItem(
        'lookman_my_orders',
        JSON.stringify(saved.filter((o) => o.id !== orderId))
      );
    } catch {
      // Ignore
    }
    setSavingOrderId('');
    if (onRefresh) onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Orders</div>
          <div className="text-2xl font-heading font-black text-[#12182b] mt-1">{stats.total}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <IndianRupee size={12} className="text-emerald-600" /> Paid Revenue (incl. GST)
          </div>
          <div className="text-2xl font-heading font-black text-emerald-700 mt-1">
            {formatINR(stats.paidRevenue)}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <CheckCircle2 size={12} className="text-[#ea0004]" /> Verified Paid Orders
          </div>
          <div className="text-2xl font-heading font-black text-[#12182b] mt-1">{stats.paidCount}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Truck size={12} className="text-blue-600" /> Delivered Orders
          </div>
          <div className="text-2xl font-heading font-black text-[#12182b] mt-1">{stats.delivered}</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-xs">
        <div>
          <h2 className="text-xl font-heading font-black text-[#12182b]">
            E-Commerce Orders &amp; Razorpay Payments ({filteredOrders.length})
          </h2>
          <p className="text-xs text-slate-500">
            Track online customer purchases, Razorpay payment IDs, GST tax invoices, and courier dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Order ID, name, phone, pay_id..."
              className="pl-9 pr-3 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs text-[#12182b] outline-none focus:border-[#ea0004] w-60"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-gray-200 rounded-xl text-xs font-semibold text-[#12182b] outline-none focus:border-[#ea0004] cursor-pointer"
          >
            <option value="all">All Statuses</option>
            <option value="paid">Paid Verified</option>
            <option value="confirmed">Confirmed</option>
            <option value="packed">Packed</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="unpaid">Pending / Failed</option>
          </select>

          <button
            type="button"
            onClick={onRefresh}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-2xl p-12 text-center text-slate-400 text-xs shadow-xs space-y-2">
          <ShoppingCart size={32} className="mx-auto text-slate-300 mb-2" />
          <p className="font-bold text-[#12182b] text-sm">No Online Orders Yet</p>
          <p>Orders placed via "Add to Cart / Buy Now" will appear here automatically with Razorpay receipts.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredOrders.map((order) => {
            const draft = trackingDrafts[order.id] || {};
            const isPaid = order.payment?.status === 'paid';
            return (
              <div
                key={order.id}
                className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono font-black text-sm text-[#101f46]">{order.id}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        isPaid
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : order.payment?.status === 'failed'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {isPaid ? 'PAID' : order.payment?.status || 'PENDING'} • RAZORPAY{' '}
                      {(order.payment?.mode || 'test').toUpperCase()} ({(order.payment?.method || 'upi').toUpperCase()})
                    </span>
                    {order.payment?.razorpayPaymentId && (
                      <span className="font-mono text-[11px] text-slate-500">
                        Pay ID: <strong className="text-slate-700">{order.payment.razorpayPaymentId}</strong>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Clock size={12} />
                      {order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => printGstInvoice(order)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#101f46] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Printer size={12} />
                      <span>GST Invoice</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingOrderId === order.id}
                      onClick={() => handleDeleteOrder(order.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete Order"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Customer Details */}
                  <div className="lg:col-span-4 bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Customer &amp; Shipping</div>
                    <div className="font-bold text-[#101f46] text-sm">{order.customer?.name}</div>
                    {order.customer?.company && (
                      <div className="font-semibold text-slate-700">{order.customer.company}</div>
                    )}
                    {order.customer?.gstin && (
                      <div className="font-mono font-bold text-[#ea0004]">GSTIN: {order.customer.gstin}</div>
                    )}
                    <div className="text-slate-600">
                      {order.customer?.address}, {order.customer?.city}, {order.customer?.state} –{' '}
                      {order.customer?.pincode}
                    </div>
                    <div className="pt-1 flex items-center gap-3 font-semibold text-slate-700">
                      <a href={`tel:${order.customer?.phone}`} className="hover:text-[#ea0004]">
                        📞 {order.customer?.phone}
                      </a>
                      <a href={`mailto:${order.customer?.email}`} className="hover:text-[#ea0004] truncate">
                        ✉️ {order.customer?.email}
                      </a>
                    </div>
                  </div>

                  {/* Ordered Items & Totals */}
                  <div className="lg:col-span-5 bg-slate-50 p-3.5 rounded-xl border border-slate-100 flex flex-col justify-between space-y-2">
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Ordered Hardware</div>
                      {(order.items || []).map((it, idx) => (
                        <div key={idx} className="flex items-center justify-between">
                          <span className="truncate pr-2">
                            <strong className="text-[#101f46]">{it.name}</strong>{' '}
                            <span className="font-mono text-[#ea0004]">({it.productCode})</span> × {it.quantity}
                          </span>
                          <span className="font-bold shrink-0">{formatINR(it.lineTotal)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                      <span className="text-slate-500">
                        Subtotal {formatINR(order.pricing?.subtotal)} + GST {formatINR(order.pricing?.gstAmount)} + Ship{' '}
                        {order.pricing?.shipping === 0 ? 'FREE' : formatINR(order.pricing?.shipping)}
                      </span>
                      <span className="font-heading font-black text-sm text-[#ea0004]">
                        {formatINR(order.pricing?.grandTotal)}
                      </span>
                    </div>
                  </div>

                  {/* Fulfillment & Tracking Controls */}
                  <div className="lg:col-span-3 bg-slate-50 p-3.5 rounded-xl border border-slate-100 space-y-2.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                        Fulfillment Status
                      </label>
                      <select
                        value={order.orderStatus || 'confirmed'}
                        disabled={savingOrderId === order.id}
                        onChange={(e) => handleUpdateOrder(order, e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg bg-white border border-slate-200 font-bold text-xs text-[#101f46] cursor-pointer"
                      >
                        <option value="pending_payment">Pending Payment</option>
                        {ORDER_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <input
                        type="text"
                        placeholder="Courier (e.g. BlueDart / DTDC)"
                        value={draft.courierName !== undefined ? draft.courierName : (order.courierName || '')}
                        onChange={(e) =>
                          setTrackingDrafts((prev) => ({
                            ...prev,
                            [order.id]: { ...prev[order.id], courierName: e.target.value },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Tracking / AWB No."
                          value={
                            draft.trackingNumber !== undefined
                              ? draft.trackingNumber
                              : (order.trackingNumber || '')
                          }
                          onChange={(e) =>
                            setTrackingDrafts((prev) => ({
                              ...prev,
                              [order.id]: { ...prev[order.id], trackingNumber: e.target.value },
                            }))
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-mono"
                        />
                        <button
                          type="button"
                          disabled={savingOrderId === order.id}
                          onClick={() => handleUpdateOrder(order)}
                          className="px-3 py-1.5 rounded-lg text-white font-bold text-[11px] cursor-pointer shrink-0"
                          style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
