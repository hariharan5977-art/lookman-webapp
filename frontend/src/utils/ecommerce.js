export const GST_RATE = 18;
export const FREE_SHIPPING_THRESHOLD = 5000;
export const FLAT_SHIPPING_FEE = 199;

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const DEFAULT_MODEL_PRICES = {
  'CO-H-2BFDML(V)': { price: 1450, mrp: 1850 },
  'CO-H-2DFDML(V)': { price: 1390, mrp: 1790 },
};

export function formatINR(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(num));
}

export function resolveProductPrice(product) {
  const explicit = Number(product?.price);
  if (Number.isFinite(explicit) && explicit > 0) {
    return Math.round(explicit);
  }
  const code = String(product?.productCode || product?.model || '').toUpperCase().trim();
  if (DEFAULT_MODEL_PRICES[code]) {
    return DEFAULT_MODEL_PRICES[code].price;
  }
  const text = `${code} ${product?.name || ''} ${product?.category || ''}`.toUpperCase();
  if (text.includes('PTZ') || text.includes('SPEED DOME')) return 14999;
  if (text.includes('NVR')) return 6499;
  if (text.includes('XVR') || text.includes('DVR')) return 4999;
  if (text.includes('SWITCH') || text.includes('POE')) return 3499;
  if (text.includes('4K') || text.includes('8MP')) return 4299;
  if (text.includes('IP CAMERA') || text.includes('HD IP') || text.includes('AI')) return 2499;
  if (text.includes('TURRET') || text.includes('DOME')) return 1390;
  return 1450;
}

export function resolveProductMrp(product) {
  const price = resolveProductPrice(product);
  const explicitMrp = Number(product?.mrp);
  if (Number.isFinite(explicitMrp) && explicitMrp > price) {
    return Math.round(explicitMrp);
  }
  const code = String(product?.productCode || product?.model || '').toUpperCase().trim();
  if (DEFAULT_MODEL_PRICES[code] && DEFAULT_MODEL_PRICES[code].mrp > price) {
    return DEFAULT_MODEL_PRICES[code].mrp;
  }
  return Math.round((price * 1.25) / 10) * 10;
}

export function resolveProductStock(product) {
  if (product && product.stock !== undefined && product.stock !== null && !Number.isNaN(Number(product.stock))) {
    return Math.max(0, parseInt(product.stock, 10));
  }
  return 40;
}

export function calculateDiscountPercent(price, mrp) {
  if (!mrp || mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export function calculateOrderTotals(items = [], state = 'Tamil Nadu') {
  const subtotal = items.reduce((sum, item) => {
    const unitPrice = resolveProductPrice(item);
    const qty = Math.max(1, Number(item.quantity) || 1);
    return sum + unitPrice * qty;
  }, 0);

  const gstAmount = Math.round(subtotal * (GST_RATE / 100));
  const isTamilNadu = String(state || '').trim().toLowerCase() === 'tamil nadu';
  const cgst = isTamilNadu ? Math.round(gstAmount / 2) : 0;
  const sgst = isTamilNadu ? gstAmount - cgst : 0;
  const igst = isTamilNadu ? 0 : gstAmount;
  const shipping = subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;
  const grandTotal = subtotal + gstAmount + shipping;

  return {
    subtotal,
    gstRate: GST_RATE,
    cgst,
    sgst,
    igst,
    gstAmount,
    isTamilNadu,
    shipping,
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    remainingForFreeShipping: Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal),
    grandTotal,
    currency: 'INR',
  };
}

let razorpayLoadPromise = null;

export function loadRazorpayCheckoutScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayLoadPromise) return razorpayLoadPromise;

  razorpayLoadPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

  return razorpayLoadPromise;
}

export function trackEcommerceEvent(eventName, ecommercePayload = {}) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: eventName,
    ecommerce: {
      currency: 'INR',
      ...ecommercePayload,
    },
  });
}

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printGstInvoice(order) {
  if (typeof window === 'undefined' || !order) return;
  const win = window.open('', '_blank', 'width=860,height=920');
  if (!win) return;

  const p = order.pricing || {};
  const c = order.customer || {};
  const pay = order.payment || {};
  const created = order.createdAt ? new Date(order.createdAt).toLocaleString('en-IN') : new Date().toLocaleString('en-IN');

  const itemRows = (order.items || [])
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">
          <strong>${escapeHtml(item.name)}</strong><br/>
          <span style="font-size:11px;color:#64748b;font-family:monospace;">Code: ${escapeHtml(item.productCode || item.productId)} • HSN: 85258900</span>
        </td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:center;">${Number(item.quantity) || 1}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right;">${formatINR(item.unitPrice)}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${formatINR(item.lineTotal)}</td>
      </tr>`
    )
    .join('');

  const taxRows =
    p.cgst > 0
      ? `<tr><td style="padding:6px 0;color:#475569;">CGST (9%)</td><td style="padding:6px 0;text-align:right;font-weight:600;">${formatINR(p.cgst)}</td></tr>
         <tr><td style="padding:6px 0;color:#475569;">SGST (9%)</td><td style="padding:6px 0;text-align:right;font-weight:600;">${formatINR(p.sgst)}</td></tr>`
      : `<tr><td style="padding:6px 0;color:#475569;">IGST (18%)</td><td style="padding:6px 0;text-align:right;font-weight:600;">${formatINR(p.igst || p.gstAmount)}</td></tr>`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Tax Invoice ${escapeHtml(order.id)} - Lookman Distribution</title>
  <style>
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 0; padding: 28px; background: #fff; }
    .box { max-width: 780px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #ea0004; padding-bottom: 16px; margin-bottom: 20px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th { background: #f8fafc; text-align: left; padding: 10px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; border-bottom: 1px solid #cbd5e1; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; font-size: 13px; margin-bottom: 18px; }
    .summary { width: 300px; margin-left: auto; margin-top: 16px; font-size: 13px; }
    .print-btn { margin-top: 20px; background: #ea0004; color: #fff; border: none; padding: 10px 20px; border-radius: 8px; font-weight: 700; cursor: pointer; }
    @media print { .print-btn { display: none; } body { padding: 0; } .box { border: none; } }
  </style>
</head>
<body>
  <div class="box">
    <div class="top">
      <div>
        <div style="font-size:22px;font-weight:900;color:#ea0004;letter-spacing:-0.02em;">LOOKMAN DISTRIBUTION PRIVATE LIMITED</div>
        <div style="font-size:12px;color:#475569;margin-top:4px;max-width:410px;line-height:1.5;">
          Ground Floor, New No.15, Old No.3, 2nd Street Extension, 3rd Main Road CIT Nagar, Nandanam, Chennai – 600035, Tamil Nadu<br/>
          Phone / WhatsApp: +91 78453 68666 • Email: contact@lookman.xyz
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:18px;font-weight:800;color:#101f46;">TAX INVOICE</div>
        <div style="font-size:12px;color:#475569;margin-top:4px;">Order ID: <strong>${escapeHtml(order.id)}</strong></div>
        <div style="font-size:12px;color:#475569;">Date: ${escapeHtml(created)}</div>
        <div style="margin-top:6px;"><span class="badge">${escapeHtml((pay.status || 'paid').toUpperCase())} • RAZORPAY ${escapeHtml((pay.mode || 'test').toUpperCase())}</span></div>
      </div>
    </div>

    <div class="grid">
      <div style="background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e2e8f0;">
        <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:6px;">Bill To &amp; Ship To</div>
        <div style="font-weight:700;color:#101f46;">${escapeHtml(c.name)}</div>
        ${c.company ? `<div style="font-weight:600;color:#334155;">${escapeHtml(c.company)}</div>` : ''}
        ${c.gstin ? `<div style="font-size:12px;color:#ea0004;font-weight:700;">GSTIN: ${escapeHtml(c.gstin)}</div>` : ''}
        <div style="color:#475569;margin-top:4px;line-height:1.45;">
          ${escapeHtml(c.address)}<br/>
          ${escapeHtml(c.city)}, ${escapeHtml(c.state)} – ${escapeHtml(c.pincode)}<br/>
          Phone: ${escapeHtml(c.phone)} • Email: ${escapeHtml(c.email)}
        </div>
      </div>
      <div style="background:#f8fafc;padding:12px;border-radius:8px;border:1px solid #e2e8f0;">
        <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:6px;">Payment &amp; Dispatch Details</div>
        <div style="line-height:1.6;color:#334155;">
          <div>Gateway: <strong>Razorpay (${escapeHtml((pay.method || 'UPI').toUpperCase())})</strong></div>
          <div>Payment ID: <strong style="font-family:monospace;">${escapeHtml(pay.razorpayPaymentId || 'Verified')}</strong></div>
          <div>Razorpay Order: <span style="font-family:monospace;font-size:11px;">${escapeHtml(pay.razorpayOrderId || '-')}</span></div>
          <div>Fulfillment: <strong>${escapeHtml((order.orderStatus || 'confirmed').toUpperCase())}</strong></div>
          ${order.trackingNumber ? `<div>Tracking: <strong>${escapeHtml(order.courierName ? order.courierName + ' — ' : '')}${escapeHtml(order.trackingNumber)}</strong></div>` : ''}
        </div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:40px;">#</th>
          <th>Product Description</th>
          <th style="width:70px;text-align:center;">Qty</th>
          <th style="width:110px;text-align:right;">Unit Price</th>
          <th style="width:120px;text-align:right;">Amount (INR)</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <table class="summary">
      <tr><td style="padding:6px 0;color:#475569;">Taxable Subtotal</td><td style="padding:6px 0;text-align:right;font-weight:600;">${formatINR(p.subtotal)}</td></tr>
      ${taxRows}
      <tr><td style="padding:6px 0;color:#475569;">Insured Shipping</td><td style="padding:6px 0;text-align:right;font-weight:600;">${p.shipping === 0 ? 'FREE' : formatINR(p.shipping)}</td></tr>
      <tr style="border-top:2px solid #0f172a;">
        <td style="padding:10px 0;font-weight:800;font-size:15px;">Grand Total (INR)</td>
        <td style="padding:10px 0;text-align:right;font-weight:900;font-size:16px;color:#ea0004;">${formatINR(p.grandTotal)}</td>
      </tr>
    </table>

    <div style="margin-top:24px;padding-top:12px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;display:flex;justify-content:space-between;">
      <span>All Color On / Lookman hardware carries official manufacturer warranty.</span>
      <span>Computer-generated Tax Invoice • No signature required</span>
    </div>

    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
