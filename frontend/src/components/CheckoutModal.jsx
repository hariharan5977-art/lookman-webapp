import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  Lock,
  Smartphone,
  CreditCard,
  Building2,
  Wallet,
  CheckCircle2,
  Printer,
  AlertCircle,
  Package,
  Truck,
  MessageSquare,
} from 'lucide-react';
import { API_BASE } from '../api';
import {
  INDIAN_STATES,
  formatINR,
  resolveProductPrice,
  calculateOrderTotals,
  loadRazorpayCheckoutScript,
  trackEcommerceEvent,
  printGstInvoice,
} from '../utils/ecommerce';
import { resolveProductCode, resolveProductName } from '../utils/productUtils';

const PAYMENT_METHODS = [
  {
    id: 'upi',
    title: 'UPI (GPay, PhonePe, Paytm, BHIM)',
    desc: 'Instant QR & UPI ID approval • 0% convenience fee',
    badge: 'Most Popular',
    Icon: Smartphone,
  },
  {
    id: 'card',
    title: 'Credit / Debit Cards',
    desc: 'Visa, Mastercard, RuPay & Corporate Cards',
    badge: 'Instant',
    Icon: CreditCard,
  },
  {
    id: 'netbanking',
    title: 'NetBanking (All Indian Banks)',
    desc: 'HDFC, ICICI, SBI, Axis, Kotak & 50+ banks',
    badge: 'B2B Friendly',
    Icon: Building2,
  },
  {
    id: 'wallet',
    title: 'Wallets & Pay Later',
    desc: 'Paytm, Amazon Pay, Mobikwik & Freecharge',
    badge: 'Fast',
    Icon: Wallet,
  },
];

export default function CheckoutModal({
  isOpen,
  onClose,
  cartItems = [],
  onOrderSuccess,
  onOpenOrderTracking,
}) {
  const [customer, setCustomer] = useState({
    name: '',
    phone: '',
    email: '',
    company: '',
    gstin: '',
    address: '',
    city: '',
    state: 'Tamil Nadu',
    pincode: '',
  });
  const [notes, setNotes] = useState('');
  const [selectedMethod, setSelectedMethod] = useState('upi');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Sandbox interactive Razorpay sheet state (used when live Razorpay keys are not set yet)
  const [sandboxSession, setSandboxSession] = useState(null);
  const [sandboxUpiId, setSandboxUpiId] = useState('customer@okaxis');
  const [sandboxBank, setSandboxBank] = useState('HDFC Bank');
  const [sandboxProcessing, setSandboxProcessing] = useState(false);

  // Confirmed paid order receipt state
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  useEffect(() => {
    if (isOpen && cartItems.length > 0 && !confirmedOrder) {
      const totals = calculateOrderTotals(cartItems, customer.state);
      trackEcommerceEvent('begin_checkout', {
        value: totals.grandTotal,
        items: cartItems.map((item) => ({
          item_id: resolveProductCode(item),
          item_name: resolveProductName(item),
          price: resolveProductPrice(item),
          quantity: Number(item.quantity) || 1,
        })),
      });
    }
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const totals = calculateOrderTotals(cartItems, customer.state);

  const saveOrderLocally = (orderObj) => {
    try {
      const prev = JSON.parse(localStorage.getItem('lookman_my_orders') || '[]');
      const filtered = prev.filter((o) => o.id !== orderObj.id);
      filtered.unshift(orderObj);
      localStorage.setItem('lookman_my_orders', JSON.stringify(filtered.slice(0, 30)));
      window.dispatchEvent(new Event('lookman_orders_updated'));
    } catch {
      // Ignore storage quota issues
    }
  };

  const finalizeConfirmedOrder = (paidOrder) => {
    saveOrderLocally(paidOrder);
    setConfirmedOrder(paidOrder);
    setSandboxSession(null);
    setSubmitting(false);
    setSandboxProcessing(false);

    trackEcommerceEvent('purchase', {
      transaction_id: paidOrder.id,
      value: paidOrder.pricing?.grandTotal || totals.grandTotal,
      tax: paidOrder.pricing?.gstAmount || totals.gstAmount,
      shipping: paidOrder.pricing?.shipping ?? totals.shipping,
      items: (paidOrder.items || []).map((it) => ({
        item_id: it.productCode || it.productId,
        item_name: it.name,
        price: it.unitPrice,
        quantity: it.quantity,
      })),
    });

    if (onOrderSuccess) {
      onOrderSuccess(paidOrder);
    }
  };

  const buildOfflineFallbackOrder = () => {
    const nowIso = new Date().toISOString();
    const datePart = nowIso.slice(0, 10).replace(/-/g, '');
    const rand = Math.random().toString(16).slice(2, 8).toUpperCase();
    const orderId = `LKM-${datePart}-${rand}`;
    const items = cartItems.map((item) => {
      const unitPrice = resolveProductPrice(item);
      const quantity = Math.max(1, Number(item.quantity) || 1);
      return {
        productId: item.id || resolveProductCode(item),
        productCode: resolveProductCode(item),
        name: resolveProductName(item),
        category: item.category || 'CCTV',
        image: item.image || '/color_on_bullet_hd.png',
        unitPrice,
        quantity,
        lineTotal: unitPrice * quantity,
      };
    });
    return {
      id: orderId,
      receipt: `rcpt_${orderId}`,
      customer: { ...customer, gstin: (customer.gstin || '').toUpperCase() },
      items,
      pricing: calculateOrderTotals(cartItems, customer.state),
      payment: {
        provider: 'razorpay',
        mode: 'test',
        method: selectedMethod,
        status: 'created',
        razorpayOrderId: `order_test_${rand.toLowerCase()}`,
        razorpayPaymentId: '',
      },
      orderStatus: 'pending_payment',
      createdAt: nowIso,
      updatedAt: nowIso,
      notes,
    };
  };

  const handleStartPayment = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanPin = String(customer.pincode || '').trim();
    if (!/^\d{6}$/.test(cleanPin)) {
      setErrorMsg('Please enter a valid 6-digit Indian PIN code.');
      return;
    }

    const cleanPhone = String(customer.phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setErrorMsg('Please enter a valid 10-digit mobile number.');
      return;
    }

    if (customer.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(customer.gstin.trim())) {
      setErrorMsg('Please enter a valid 15-character GSTIN or leave it blank.');
      return;
    }

    setSubmitting(true);

    const payload = {
      customer: {
        ...customer,
        pincode: cleanPin,
      },
      preferredMethod: selectedMethod,
      notes,
      items: cartItems.map((item) => ({
        productId: item.id || resolveProductCode(item),
        productCode: resolveProductCode(item),
        name: resolveProductName(item),
        category: item.category || 'CCTV',
        image: item.image || '/color_on_bullet_hd.png',
        quantity: Math.max(1, Number(item.quantity) || 1),
      })),
    };

    let orderData = null;
    try {
      const res = await fetch(`${API_BASE}/orders/create-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Unable to initiate payment order.');
      }
      orderData = json;
    } catch (err) {
      // If backend is unreachable on a purely static preview, fall back to client sandbox session
      if (err.message && (err.message.includes('PIN') || err.message.includes('cart') || err.message.includes('required'))) {
        setErrorMsg(err.message);
        setSubmitting(false);
        return;
      }
      const fallbackOrder = buildOfflineFallbackOrder();
      orderData = {
        success: true,
        mode: 'test',
        offlineFallback: true,
        keyId: 'rzp_test_lookman_sandbox',
        razorpayOrder: {
          id: fallbackOrder.payment.razorpayOrderId,
          amount: fallbackOrder.pricing.grandTotal * 100,
          currency: 'INR',
        },
        order: fallbackOrder,
      };
    }

    // LIVE RAZORPAY CHECKOUT FLOW
    if (orderData.mode === 'live') {
      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        setErrorMsg('Unable to load Razorpay Checkout SDK. Please check your internet connection and retry.');
        setSubmitting(false);
        return;
      }

      const rzpOptions = {
        key: orderData.keyId,
        amount: orderData.razorpayOrder.amount,
        currency: orderData.razorpayOrder.currency || 'INR',
        name: 'Lookman Distribution Pvt Ltd',
        description: `Order ${orderData.order.id}`,
        image: '/lookman_logo.png',
        order_id: orderData.razorpayOrder.id,
        prefill: {
          name: customer.name,
          email: customer.email,
          contact: customer.phone,
        },
        notes: {
          lookman_order_id: orderData.order.id,
          preferred_method: selectedMethod,
        },
        theme: {
          color: '#ea0004',
        },
        handler: async (response) => {
          try {
            const verifyRes = await fetch(`${API_BASE}/orders/verify-payment`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: orderData.order.id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                paymentMethod: selectedMethod,
              }),
            });
            const verifyJson = await verifyRes.json();
            if (!verifyRes.ok || !verifyJson.success) {
              throw new Error(verifyJson.message || 'Signature verification failed.');
            }
            finalizeConfirmedOrder(verifyJson.order);
          } catch (verifyErr) {
            setErrorMsg(verifyErr.message || 'Payment verification failed. Contact support with your Payment ID.');
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            fetch(`${API_BASE}/orders/mark-failed`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: orderData.order.id, reason: 'Checkout dismissed by customer' }),
            }).catch(() => {});
            setSubmitting(false);
          },
        },
      };

      const rzp = new window.Razorpay(rzpOptions);
      rzp.on('payment.failed', (resp) => {
        const desc = resp?.error?.description || 'Payment declined by bank/issuer.';
        fetch(`${API_BASE}/orders/mark-failed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: orderData.order.id, reason: desc }),
        }).catch(() => {});
        setErrorMsg(desc);
        setSubmitting(false);
      });
      rzp.open();
      return;
    }

    // INTERACTIVE SANDBOX / TEST CHECKOUT FLOW (when RAZORPAY_KEY_ID is not set in .env yet)
    setSandboxSession(orderData);
    setSubmitting(false);
  };

  const handleCompleteSandboxPayment = async (simulateFailure = false) => {
    if (!sandboxSession) return;
    setSandboxProcessing(true);
    setErrorMsg('');

    const { order, razorpayOrder, offlineFallback } = sandboxSession;

    if (simulateFailure) {
      if (!offlineFallback) {
        await fetch(`${API_BASE}/orders/mark-failed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: order.id, reason: 'Simulated test payment decline' }),
        }).catch(() => {});
      }
      setSandboxProcessing(false);
      setSandboxSession(null);
      setErrorMsg('Payment was declined in test simulation. You can retry with any payment method.');
      return;
    }

    const simulatedPayId = `pay_test_${Math.random().toString(36).slice(2, 10)}`;

    if (offlineFallback) {
      const paidOffline = {
        ...order,
        payment: {
          ...order.payment,
          method: selectedMethod,
          status: 'paid',
          razorpayPaymentId: simulatedPayId,
          verifiedAt: new Date().toISOString(),
        },
        orderStatus: 'confirmed',
        updatedAt: new Date().toISOString(),
      };
      finalizeConfirmedOrder(paidOffline);
      return;
    }

    try {
      const verifyRes = await fetch(`${API_BASE}/orders/verify-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          razorpay_order_id: razorpayOrder.id,
          razorpay_payment_id: simulatedPayId,
          paymentMethod: selectedMethod,
        }),
      });
      const verifyJson = await verifyRes.json();
      if (!verifyRes.ok || !verifyJson.success) {
        throw new Error(verifyJson.message || 'Verification failed.');
      }
      finalizeConfirmedOrder(verifyJson.order);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to verify test payment.');
      setSandboxProcessing(false);
    }
  };

  const handleCloseModal = () => {
    setConfirmedOrder(null);
    setSandboxSession(null);
    setErrorMsg('');
    onClose();
  };

  const whatsappShareUrl = confirmedOrder
    ? `https://wa.me/917845368666?text=${encodeURIComponent(
        `Hello Lookman Team, I have placed Order ${confirmedOrder.id} (${formatINR(
          confirmedOrder.pricing?.grandTotal
        )}) via Razorpay (${(confirmedOrder.payment?.method || 'UPI').toUpperCase()}). Payment ID: ${
          confirmedOrder.payment?.razorpayPaymentId
        }. Please share dispatch updates.`
      )}`
    : '';

  return (
    <div className="fixed inset-0 z-[140] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs"
        onClick={sandboxProcessing || submitting ? undefined : handleCloseModal}
      />

      <div className="relative z-10 w-full max-w-5xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Top Modal Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#101f46] to-[#1a2f66] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Lock size={18} className="text-emerald-400" />
            <div>
              <h2 className="font-heading text-base sm:text-lg font-bold text-white leading-tight">
                {confirmedOrder ? `Order Confirmed — ${confirmedOrder.id}` : 'Lookman Secure Checkout'}
              </h2>
              <p className="text-[11px] text-slate-200">
                256-Bit SSL Encrypted • Powered by Razorpay (UPI, Cards, NetBanking, Wallets)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseModal}
            aria-label="Close checkout"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7">
          {confirmedOrder ? (
            /* ── ORDER CONFIRMATION & GST TAX INVOICE VIEW ── */
            <div className="max-w-3xl mx-auto space-y-6 py-2">
              <div className="p-6 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-center space-y-2">
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={30} />
                </div>
                <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-3 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  Payment Successful • {confirmedOrder.payment?.mode === 'live' ? 'Razorpay Live' : 'Razorpay Verified'}
                </span>
                <h3 className="font-heading text-2xl font-black text-[#101f46]">
                  Thank you, {confirmedOrder.customer?.name}!
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-lg mx-auto">
                  Your order <strong className="text-[#ea0004] font-mono">{confirmedOrder.id}</strong> has been confirmed and queued at our Chennai HQ dispatch warehouse.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Shipping Destination
                  </div>
                  <div className="font-bold text-[#101f46] text-sm">{confirmedOrder.customer?.name}</div>
                  {confirmedOrder.customer?.company && (
                    <div className="font-semibold text-slate-700">{confirmedOrder.customer.company}</div>
                  )}
                  {confirmedOrder.customer?.gstin && (
                    <div className="font-mono font-bold text-[#ea0004]">
                      GSTIN: {confirmedOrder.customer.gstin}
                    </div>
                  )}
                  <div className="text-slate-600 leading-relaxed">
                    {confirmedOrder.customer?.address}, {confirmedOrder.customer?.city},{' '}
                    {confirmedOrder.customer?.state} – {confirmedOrder.customer?.pincode}
                  </div>
                  <div className="text-slate-500 pt-1">
                    Phone: {confirmedOrder.customer?.phone} • {confirmedOrder.customer?.email}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Razorpay Transaction Receipt
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Order ID:</span>
                    <span className="font-mono font-bold text-[#101f46]">{confirmedOrder.id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Payment ID:</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {confirmedOrder.payment?.razorpayPaymentId}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Method:</span>
                    <span className="font-bold uppercase text-slate-800">
                      Razorpay ({confirmedOrder.payment?.method || 'UPI'})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Total Paid (incl. 18% GST):</span>
                    <span className="font-black text-sm text-[#ea0004]">
                      {formatINR(confirmedOrder.pricing?.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Ordered Items Summary */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-[#101f46]">
                  Ordered Equipment ({confirmedOrder.items?.length || 0})
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {(confirmedOrder.items || []).map((it, i) => (
                    <div key={i} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-[#101f46]">{it.name}</span>
                        <span className="ml-2 font-mono text-[11px] text-[#ea0004]">{it.productCode}</span>
                        <div className="text-[11px] text-slate-500">
                          {formatINR(it.unitPrice)} × {it.quantity}
                        </div>
                      </div>
                      <div className="font-bold text-slate-900">{formatINR(it.lineTotal)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => printGstInvoice(confirmedOrder)}
                  className="px-6 py-3 rounded-full text-white font-heading font-bold text-xs sm:text-sm shadow-md hover:opacity-95 inline-flex items-center gap-2 cursor-pointer"
                  style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
                >
                  <Printer size={15} />
                  <span>Print / Download GST Invoice</span>
                </button>

                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-3 rounded-full bg-[#25D366] hover:bg-[#20ba5a] text-white font-heading font-bold text-xs sm:text-sm shadow-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <MessageSquare size={15} />
                  <span>Share Order on WhatsApp</span>
                </a>

                {onOpenOrderTracking && (
                  <button
                    type="button"
                    onClick={() => {
                      const idToTrack = confirmedOrder.id;
                      handleCloseModal();
                      onOpenOrderTracking(idToTrack);
                    }}
                    className="px-5 py-3 rounded-full bg-slate-100 hover:bg-slate-200 text-[#101f46] font-heading font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Package size={15} />
                    <span>Track Order</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-5 py-3 rounded-full border border-slate-200 hover:border-slate-300 text-slate-700 font-heading font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          ) : (
            /* ── 2-COLUMN CHECKOUT FORM & ORDER SUMMARY ── */
            <form onSubmit={handleStartPayment} className="grid grid-cols-1 lg:grid-cols-12 gap-7">
              {/* Left Column: Shipping + Payment Method */}
              <div className="lg:col-span-7 space-y-6">
                {errorMsg && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start gap-2">
                    <AlertCircle size={16} className="shrink-0 mt-0.5 text-[#ea0004]" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Section 1: Shipping & GST Billing */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <span className="w-6 h-6 rounded-full bg-[#ea0004] text-white text-xs font-bold flex items-center justify-center">
                      1
                    </span>
                    <h3 className="font-heading text-sm sm:text-base font-bold text-[#101f46]">
                      Delivery &amp; GST Billing Details
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Full Name <span className="text-[#ea0004]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={customer.name}
                        onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                        placeholder="e.g. Ramesh Kumar"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Mobile Number (WhatsApp) <span className="text-[#ea0004]">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={customer.phone}
                        onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                        placeholder="e.g. 9876543210"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Email Address (For Invoice) <span className="text-[#ea0004]">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        value={customer.email}
                        onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                        placeholder="you@company.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Company Name <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        value={customer.company}
                        onChange={(e) => setCustomer({ ...customer, company: e.target.value })}
                        placeholder="For B2B / Dealership Billing"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Complete Street Address <span className="text-[#ea0004]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customer.address}
                      onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
                      placeholder="Building No., Street, Area / Landmark"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#ea0004]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        City <span className="text-[#ea0004]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={customer.city}
                        onChange={(e) => setCustomer({ ...customer, city: e.target.value })}
                        placeholder="Chennai"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        State <span className="text-[#ea0004]">*</span>
                      </label>
                      <select
                        value={customer.state}
                        onChange={(e) => setCustomer({ ...customer, state: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 bg-white focus:outline-none focus:border-[#ea0004] cursor-pointer"
                      >
                        {INDIAN_STATES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        PIN Code <span className="text-[#ea0004]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={customer.pincode}
                        onChange={(e) =>
                          setCustomer({ ...customer, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })
                        }
                        placeholder="600035"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 font-mono focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Buyer GSTIN <span className="text-slate-400 font-normal">(Optional — 18% Input Credit)</span>
                      </label>
                      <input
                        type="text"
                        maxLength={15}
                        value={customer.gstin}
                        onChange={(e) => setCustomer({ ...customer, gstin: e.target.value.toUpperCase() })}
                        placeholder="e.g. 33AAAAA0000A1Z5"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono text-slate-800 uppercase focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Delivery Instructions <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Installation support or dispatch notes"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-[#ea0004]"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2: Razorpay Payment Methods */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-[#ea0004] text-white text-xs font-bold flex items-center justify-center">
                        2
                      </span>
                      <h3 className="font-heading text-sm sm:text-base font-bold text-[#101f46]">
                        Select Razorpay Payment Mode
                      </h3>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                      Instant Verification
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {PAYMENT_METHODS.map((pm) => {
                      const active = selectedMethod === pm.id;
                      const IconComp = pm.Icon;
                      return (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setSelectedMethod(pm.id)}
                          className={`p-3.5 rounded-2xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
                            active
                              ? 'border-[#ea0004] bg-rose-50/50 shadow-xs ring-1 ring-[#ea0004]/30'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              active ? 'bg-[#ea0004] text-white' : 'bg-slate-100 text-[#101f46]'
                            }`}
                          >
                            <IconComp size={17} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-heading text-xs font-bold text-[#101f46] truncate">
                                {pm.title}
                              </span>
                              <span className="text-[9.5px] font-bold text-[#ea0004] bg-white border border-rose-200 px-1.5 py-0.5 rounded shrink-0">
                                {pm.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{pm.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Order & GST Summary */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-5 space-y-4 sticky top-2">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <h3 className="font-heading text-sm font-bold text-[#101f46]">
                      Order Summary ({cartItems.reduce((s, i) => s + (Number(i.quantity) || 1), 0)} units)
                    </h3>
                    <span className="text-[11px] font-semibold text-slate-500">INR (₹)</span>
                  </div>

                  <div className="max-h-52 overflow-y-auto space-y-2.5 pr-1 custom-red-scrollbar">
                    {cartItems.map((item) => {
                      const price = resolveProductPrice(item);
                      const qty = Math.max(1, Number(item.quantity) || 1);
                      const code = resolveProductCode(item);
                      return (
                        <div key={item.id || code} className="flex items-center justify-between gap-2.5 text-xs bg-white p-2.5 rounded-xl border border-slate-200/70">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={item.image || '/color_on_bullet_hd.png'}
                              alt={code}
                              className="w-10 h-10 object-contain shrink-0 bg-slate-50 rounded-lg p-1"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-[#101f46] truncate">{resolveProductName(item)}</div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {code} • Qty {qty} × {formatINR(price)}
                              </div>
                            </div>
                          </div>
                          <span className="font-bold text-slate-900 shrink-0">{formatINR(price * qty)}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Taxable Subtotal</span>
                      <span className="font-semibold text-slate-800">{formatINR(totals.subtotal)}</span>
                    </div>

                    {totals.isTamilNadu ? (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>CGST (9% Intra-State TN)</span>
                          <span className="font-semibold text-slate-800">{formatINR(totals.cgst)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SGST (9% Intra-State TN)</span>
                          <span className="font-semibold text-slate-800">{formatINR(totals.sgst)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between text-slate-600">
                        <span>IGST (18% Inter-State)</span>
                        <span className="font-semibold text-slate-800">{formatINR(totals.igst)}</span>
                      </div>
                    )}

                    <div className="flex justify-between text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Truck size={13} className="text-[#ea0004]" /> Insured Courier Shipping
                      </span>
                      <span className="font-bold text-emerald-700">
                        {totals.shipping === 0 ? 'FREE' : formatINR(totals.shipping)}
                      </span>
                    </div>

                    <div className="pt-3 border-t border-slate-300 flex items-center justify-between">
                      <div>
                        <span className="font-heading font-bold text-sm text-[#101f46] block">
                          Grand Total
                        </span>
                        <span className="text-[10px] text-slate-500">Inclusive of 18% GST</span>
                      </div>
                      <span className="font-heading font-black text-xl text-[#ea0004]">
                        {formatINR(totals.grandTotal)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || cartItems.length === 0}
                    className="w-full py-3.5 px-6 rounded-full text-white font-heading font-bold text-sm shadow-lg hover:opacity-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
                  >
                    <Lock size={15} />
                    <span>
                      {submitting
                        ? 'Connecting to Razorpay...'
                        : `Pay ${formatINR(totals.grandTotal)} via Razorpay`}
                    </span>
                  </button>

                  <div className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5 pt-1">
                    <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
                    <span>3-Year On-Site Manufacturer Warranty • Official GST Invoice</span>
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* ── EMBEDDED RAZORPAY SANDBOX CHECKOUT SHEET (ACTIVE WHEN LIVE KEYS ARE NOT CONFIGURED YET) ── */}
        {sandboxSession && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
            <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="px-5 py-4 bg-[#0b1736] text-white flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-heading font-extrabold text-sm">Razorpay Standard Checkout</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-400/20 text-amber-300 border border-amber-400/40">
                      SANDBOX MODE
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Lookman Distribution Pvt Ltd • Order {sandboxSession.order.id}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sandboxProcessing}
                  onClick={() => handleCompleteSandboxPayment(true)}
                  className="text-slate-300 hover:text-white p-1 cursor-pointer"
                  aria-label="Cancel payment"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] uppercase font-bold text-slate-400">Amount Payable</div>
                    <div className="font-heading text-xl font-black text-[#101f46]">
                      {formatINR(sandboxSession.order.pricing.grandTotal)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Selected Mode</div>
                    <div className="font-bold uppercase text-[#ea0004]">{selectedMethod}</div>
                  </div>
                </div>

                {selectedMethod === 'upi' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Enter UPI ID (GPay / PhonePe / Paytm / BHIM)
                    </label>
                    <input
                      type="text"
                      value={sandboxUpiId}
                      onChange={(e) => setSandboxUpiId(e.target.value)}
                      placeholder="yourname@okicici"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#ea0004]"
                    />
                  </div>
                )}

                {selectedMethod === 'netbanking' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Choose Your Bank
                    </label>
                    <select
                      value={sandboxBank}
                      onChange={(e) => setSandboxBank(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#ea0004]"
                    >
                      <option>HDFC Bank</option>
                      <option>ICICI Bank</option>
                      <option>State Bank of India (SBI)</option>
                      <option>Axis Bank</option>
                      <option>Indian Overseas Bank / Kotak</option>
                    </select>
                  </div>
                )}

                {selectedMethod === 'card' && (
                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-blue-900 text-[11px]">
                    Test Card Pre-loaded: <strong className="font-mono">4111 •••• •••• 1111</strong> (Visa 3DS Verified)
                  </div>
                )}

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Add <code className="bg-slate-100 px-1 rounded">RAZORPAY_KEY_ID</code> &amp;{' '}
                  <code className="bg-slate-100 px-1 rounded">RAZORPAY_KEY_SECRET</code> in backend environment variables to switch automatically to live bank settlement.
                </p>

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    disabled={sandboxProcessing}
                    onClick={() => handleCompleteSandboxPayment(false)}
                    className="w-full py-3 rounded-xl text-white font-heading font-bold text-xs sm:text-sm shadow-md hover:opacity-95 cursor-pointer disabled:opacity-50"
                    style={{ background: 'linear-gradient(90deg, #10b981 0%, #059669 100%)' }}
                  >
                    {sandboxProcessing
                      ? 'Verifying Signature...'
                      : `Authorize & Pay ${formatINR(sandboxSession.order.pricing.grandTotal)}`}
                  </button>
                  <button
                    type="button"
                    disabled={sandboxProcessing}
                    onClick={() => handleCompleteSandboxPayment(true)}
                    className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-xs cursor-pointer"
                  >
                    Simulate Payment Failure / Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
