const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Order = require('../models/Order');
const Product = require('../models/Product');
const { isMongoConnected } = require('../config/db');

const router = express.Router();
const DB_PATH = path.join(__dirname, '../data/db.json');
const FRONTEND_PRODUCTS_PATH = path.join(__dirname, '../../frontend/src/data/allProducts.json');

const GST_RATE = 18;
const FREE_SHIPPING_THRESHOLD = 5000;
const FLAT_SHIPPING_FEE = 199;
const SANDBOX_KEY_ID = 'rzp_test_lookman_sandbox';
const SANDBOX_SECRET = process.env.JWT_SECRET || 'lookman_razorpay_sandbox_secret_2026';

const DEFAULT_MODEL_PRICES = {
  'CO-H-2BFDML(V)': 1450,
  'CO-H-2DFDML(V)': 1390,
};

function getRazorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const isLive = Boolean(keyId && keySecret && !keyId.includes('YOUR_'));
  return { keyId, keySecret, isLive };
}

function readDb() {
  if (!fs.existsSync(DB_PATH)) return { products: [], orders: [] };
  const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  if (!Array.isArray(parsed.orders)) parsed.orders = [];
  return parsed;
}

function writeDb(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function readBaselineProducts() {
  try {
    if (fs.existsSync(FRONTEND_PRODUCTS_PATH)) {
      const data = JSON.parse(fs.readFileSync(FRONTEND_PRODUCTS_PATH, 'utf8'));
      return Array.isArray(data) ? data : [];
    }
  } catch {
    // Ignore read issues
  }
  return [];
}

function inferDefaultPrice(product) {
  const code = String(product?.productCode || product?.model || '').toUpperCase().trim();
  if (DEFAULT_MODEL_PRICES[code]) return DEFAULT_MODEL_PRICES[code];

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

function calculatePricing(items, state = 'Tamil Nadu') {
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const gstAmount = Math.round(subtotal * (GST_RATE / 100));
  const isTamilNadu = String(state || '').trim().toLowerCase() === 'tamil nadu';
  const cgst = isTamilNadu ? Math.round(gstAmount / 2) : 0;
  const sgst = isTamilNadu ? gstAmount - cgst : 0;
  const igst = isTamilNadu ? 0 : gstAmount;
  const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;
  const grandTotal = subtotal + gstAmount + shipping;

  return {
    subtotal,
    gstRate: GST_RATE,
    cgst,
    sgst,
    igst,
    gstAmount,
    shipping,
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    grandTotal,
    currency: 'INR',
  };
}

function generateOrderId() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `LKM-${y}${m}${d}-${rand}`;
}

function computeHmacSignature(razorpayOrderId, razorpayPaymentId, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');
}

function safeCompareHex(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function getCatalogProducts() {
  const db = readDb();
  let catalog = [...(db.products || []), ...readBaselineProducts()];
  if (isMongoConnected()) {
    try {
      const mongoProducts = await Product.find().lean();
      if (Array.isArray(mongoProducts) && mongoProducts.length > 0) {
        catalog = [...mongoProducts, ...catalog];
      }
    } catch {
      // Fallback to local catalog
    }
  }
  return catalog;
}

function findCatalogProduct(catalog, reqItem) {
  const targetId = String(reqItem.productId || reqItem.id || '').trim().toLowerCase();
  const targetCode = String(reqItem.productCode || reqItem.model || '').trim().toLowerCase();
  return catalog.find((p) => {
    const pId = String(p.id || '').trim().toLowerCase();
    const pCode = String(p.productCode || p.model || '').trim().toLowerCase();
    return (targetId && pId === targetId) || (targetCode && pCode === targetCode);
  });
}

async function createRazorpayLiveOrder({ amountPaise, receipt, orderId, customer }) {
  const { keyId, keySecret } = getRazorpayCredentials();
  const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt,
      notes: {
        lookman_order_id: orderId,
        customer_name: customer.name,
        customer_phone: customer.phone,
        customer_email: customer.email,
      },
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.id) {
    const errMsg = data?.error?.description || 'Failed to create Razorpay order';
    throw new Error(errMsg);
  }
  return data;
}

async function decrementProductStock(items) {
  const db = readDb();
  let dbChanged = false;

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const localProd = (db.products || []).find(
      (p) =>
        String(p.id) === String(item.productId) ||
        (p.model && item.productCode && p.model.toLowerCase() === item.productCode.toLowerCase())
    );
    if (localProd && typeof localProd.stock === 'number') {
      localProd.stock = Math.max(0, localProd.stock - qty);
      dbChanged = true;
    }

    if (isMongoConnected()) {
      try {
        await Product.updateOne(
          {
            $or: [{ id: item.productId }, { model: item.productCode }],
            stock: { $gt: 0 },
          },
          { $inc: { stock: -qty } }
        );
      } catch {
        // Non-blocking stock sync
      }
    }
  }

  if (dbChanged) {
    writeDb(db);
  }
}

// GET /api/orders/payment-config - Public Razorpay checkout metadata (never exposes secret)
router.get('/payment-config', (req, res) => {
  const { keyId, isLive } = getRazorpayCredentials();
  res.json({
    success: true,
    provider: 'razorpay',
    mode: isLive ? 'live' : 'test',
    keyId: isLive ? keyId : SANDBOX_KEY_ID,
    currency: 'INR',
    gstRate: GST_RATE,
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    flatShippingFee: FLAT_SHIPPING_FEE,
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  });
});

// POST /api/orders/create-payment - Create authoritative order & Razorpay order ID
router.post('/create-payment', async (req, res) => {
  try {
    const { customer, items, preferredMethod = 'upi', notes = '' } = req.body || {};

    if (!customer || !customer.name || !customer.phone || !customer.email || !customer.address || !customer.city || !customer.pincode) {
      return res.status(400).json({
        success: false,
        message: 'Complete shipping details (name, phone, email, address, city, and PIN code) are required.',
      });
    }

    if (!/^\d{6}$/.test(String(customer.pincode).trim())) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 6-digit Indian PIN code.',
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Your cart is empty. Add at least one product before checkout.',
      });
    }

    const catalog = await getCatalogProducts();
    const resolvedItems = [];

    for (const rawItem of items) {
      const quantity = Math.floor(Number(rawItem.quantity));
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 999) {
        return res.status(400).json({
          success: false,
          message: 'Invalid product quantity requested.',
        });
      }

      const matched = findCatalogProduct(catalog, rawItem);
      const baseProduct = matched || rawItem;
      const numericPrice = Number(matched?.price);
      const unitPrice =
        Number.isFinite(numericPrice) && numericPrice > 0
          ? Math.round(numericPrice)
          : inferDefaultPrice(baseProduct);

      resolvedItems.push({
        productId: String(matched?.id || rawItem.productId || rawItem.id || rawItem.productCode || Date.now()),
        productCode: String(matched?.productCode || matched?.model || rawItem.productCode || rawItem.model || '').trim(),
        name: String(matched?.name || rawItem.name || 'Lookman Surveillance Product').trim(),
        category: String(matched?.category || rawItem.category || 'CCTV').trim(),
        image: String(matched?.image || rawItem.image || '/color_on_bullet_hd.png').trim(),
        unitPrice,
        quantity,
        lineTotal: unitPrice * quantity,
      });
    }

    const cleanCustomer = {
      name: String(customer.name).trim(),
      email: String(customer.email).trim().toLowerCase(),
      phone: String(customer.phone).trim(),
      company: String(customer.company || '').trim(),
      gstin: String(customer.gstin || '').trim().toUpperCase(),
      address: String(customer.address).trim(),
      city: String(customer.city).trim(),
      state: String(customer.state || 'Tamil Nadu').trim(),
      pincode: String(customer.pincode).trim(),
    };

    const pricing = calculatePricing(resolvedItems, cleanCustomer.state);
    const amountPaise = pricing.grandTotal * 100;
    const orderId = generateOrderId();
    const receipt = `rcpt_${orderId}`;

    const { keyId, isLive } = getRazorpayCredentials();
    let razorpayOrderId = '';

    if (isLive) {
      const rzpOrder = await createRazorpayLiveOrder({
        amountPaise,
        receipt,
        orderId,
        customer: cleanCustomer,
      });
      razorpayOrderId = rzpOrder.id;
    } else {
      razorpayOrderId = `order_test_${crypto.randomBytes(6).toString('hex')}`;
    }

    const nowIso = new Date().toISOString();
    const newOrder = {
      id: orderId,
      receipt,
      customer: cleanCustomer,
      items: resolvedItems,
      pricing,
      payment: {
        provider: 'razorpay',
        mode: isLive ? 'live' : 'test',
        method: String(preferredMethod || 'upi').toLowerCase(),
        status: 'created',
        razorpayOrderId,
        razorpayPaymentId: '',
        razorpaySignature: '',
        failureReason: '',
        verifiedAt: null,
      },
      orderStatus: 'pending_payment',
      trackingNumber: '',
      courierName: '',
      notes: String(notes || '').trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (isMongoConnected()) {
      try {
        await Order.findOneAndUpdate(
          { id: orderId },
          { ...newOrder, createdAt: new Date(nowIso), updatedAt: new Date(nowIso) },
          { upsert: true, new: true }
        );
      } catch (err) {
        console.warn('MongoDB create order note:', err.message);
      }
    }

    const db = readDb();
    db.orders.unshift(newOrder);
    writeDb(db);

    res.status(201).json({
      success: true,
      mode: isLive ? 'live' : 'test',
      keyId: isLive ? keyId : SANDBOX_KEY_ID,
      razorpayOrder: {
        id: razorpayOrderId,
        amount: amountPaise,
        currency: 'INR',
        receipt,
      },
      order: newOrder,
    });
  } catch (err) {
    console.error('Create payment order error:', err.message);
    res.status(500).json({
      success: false,
      message: err.message || 'Unable to initiate Razorpay payment order.',
    });
  }
});

// POST /api/orders/verify-payment - Cryptographically verify Razorpay payment & confirm order
router.post('/verify-payment', async (req, res) => {
  try {
    const {
      orderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      paymentMethod,
    } = req.body || {};

    if (!orderId || !razorpay_order_id) {
      return res.status(400).json({
        success: false,
        message: 'orderId and razorpay_order_id are required for payment verification.',
      });
    }

    let order = null;
    if (isMongoConnected()) {
      try {
        order = await Order.findOne({ id: orderId }).lean();
      } catch {
        // Fallback to local DB
      }
    }
    const db = readDb();
    const localIndex = db.orders.findIndex((o) => String(o.id) === String(orderId));
    if (!order && localIndex >= 0) {
      order = db.orders[localIndex];
    }

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (order.payment?.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ success: false, message: 'Razorpay order ID mismatch.' });
    }

    const { keySecret, isLive } = getRazorpayCredentials();
    const orderMode = order.payment?.mode || (isLive ? 'live' : 'test');
    let finalPaymentId = String(razorpay_payment_id || '').trim();
    let finalSignature = String(razorpay_signature || '').trim();

    if (orderMode === 'live') {
      if (!finalPaymentId || !finalSignature) {
        return res.status(400).json({
          success: false,
          message: 'Missing Razorpay payment ID or cryptographic signature.',
        });
      }
      const expected = computeHmacSignature(razorpay_order_id, finalPaymentId, keySecret);
      if (!safeCompareHex(expected, finalSignature)) {
        return res.status(400).json({
          success: false,
          message: 'Payment signature verification failed. Transaction was not confirmed.',
        });
      }
    } else {
      if (!razorpay_order_id.startsWith('order_test_')) {
        return res.status(400).json({ success: false, message: 'Invalid sandbox order identifier.' });
      }
      if (!finalPaymentId) {
        finalPaymentId = `pay_test_${crypto.randomBytes(6).toString('hex')}`;
      }
      finalSignature = computeHmacSignature(razorpay_order_id, finalPaymentId, SANDBOX_SECRET);
    }

    const verifiedAt = new Date().toISOString();
    const alreadyPaid = order.payment?.status === 'paid';
    const updatedOrder = {
      ...order,
      payment: {
        ...order.payment,
        method: String(paymentMethod || order.payment?.method || 'upi').toLowerCase(),
        status: 'paid',
        razorpayPaymentId: finalPaymentId,
        razorpaySignature: finalSignature,
        failureReason: '',
        verifiedAt,
      },
      orderStatus: order.orderStatus === 'pending_payment' ? 'confirmed' : order.orderStatus,
      updatedAt: verifiedAt,
    };

    if (isMongoConnected()) {
      try {
        await Order.findOneAndUpdate(
          { id: orderId },
          {
            $set: {
              payment: { ...updatedOrder.payment, verifiedAt: new Date(verifiedAt) },
              orderStatus: updatedOrder.orderStatus,
              updatedAt: new Date(verifiedAt),
            },
          },
          { new: true }
        );
      } catch (err) {
        console.warn('MongoDB verify order note:', err.message);
      }
    }

    if (localIndex >= 0) {
      db.orders[localIndex] = updatedOrder;
    } else {
      db.orders.unshift(updatedOrder);
    }
    writeDb(db);

    if (!alreadyPaid) {
      await decrementProductStock(updatedOrder.items || []);
    }

    res.json({
      success: true,
      message: 'Payment verified and order confirmed.',
      order: updatedOrder,
    });
  } catch (err) {
    console.error('Verify payment error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Unable to verify payment right now.',
    });
  }
});

// POST /api/orders/mark-failed - Record cancelled/failed payment attempt
router.post('/mark-failed', async (req, res) => {
  const { orderId, reason = 'Payment cancelled by customer' } = req.body || {};
  if (!orderId) {
    return res.status(400).json({ success: false, message: 'orderId is required' });
  }

  const nowIso = new Date().toISOString();
  if (isMongoConnected()) {
    try {
      await Order.findOneAndUpdate(
        { id: orderId, 'payment.status': { $ne: 'paid' } },
        {
          $set: {
            'payment.status': 'failed',
            'payment.failureReason': String(reason).slice(0, 240),
            updatedAt: new Date(nowIso),
          },
        }
      );
    } catch {
      // Non-blocking
    }
  }

  const db = readDb();
  const idx = db.orders.findIndex((o) => String(o.id) === String(orderId));
  if (idx >= 0 && db.orders[idx].payment?.status !== 'paid') {
    db.orders[idx].payment.status = 'failed';
    db.orders[idx].payment.failureReason = String(reason).slice(0, 240);
    db.orders[idx].updatedAt = nowIso;
    writeDb(db);
  }

  res.json({ success: true });
});

// GET /api/orders/track/:orderId - Customer order status lookup
router.get('/track/:orderId', async (req, res) => {
  const target = String(req.params.orderId || '').trim().toUpperCase();
  if (!target) {
    return res.status(400).json({ success: false, message: 'Order ID is required.' });
  }

  let found = null;
  if (isMongoConnected()) {
    try {
      found = await Order.findOne({ id: target }).lean();
    } catch {
      // Fallback
    }
  }
  if (!found) {
    const db = readDb();
    found = db.orders.find((o) => String(o.id || '').toUpperCase() === target);
  }

  if (!found) {
    return res.status(404).json({ success: false, message: 'No order found with that Order ID.' });
  }

  res.json({ success: true, order: found });
});

// GET /api/orders - List all orders for Admin Dashboard
router.get('/', async (req, res) => {
  if (isMongoConnected()) {
    try {
      const mongoOrders = await Order.find().sort({ createdAt: -1 }).lean();
      return res.json({
        success: true,
        source: 'mongodb',
        orders: mongoOrders,
      });
    } catch (err) {
      console.warn('MongoDB list orders fallback:', err.message);
    }
  }

  const db = readDb();
  res.json({
    success: true,
    source: 'local_db',
    orders: db.orders || [],
  });
});

// PATCH /api/orders/:id/status - Admin order fulfillment status update
router.patch('/:id/status', async (req, res) => {
  const orderId = String(req.params.id || '').trim();
  const { orderStatus, trackingNumber, courierName } = req.body || {};
  const allowedStatuses = ['pending_payment', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'];

  if (orderStatus && !allowedStatuses.includes(orderStatus)) {
    return res.status(400).json({ success: false, message: 'Invalid order status value.' });
  }

  const nowIso = new Date().toISOString();
  const updates = { updatedAt: nowIso };
  if (orderStatus) updates.orderStatus = orderStatus;
  if (trackingNumber !== undefined) updates.trackingNumber = String(trackingNumber).trim();
  if (courierName !== undefined) updates.courierName = String(courierName).trim();

  let updatedOrder = null;
  if (isMongoConnected()) {
    try {
      updatedOrder = await Order.findOneAndUpdate(
        { id: orderId },
        { $set: { ...updates, updatedAt: new Date(nowIso) } },
        { new: true }
      ).lean();
    } catch {
      // Fallback
    }
  }

  const db = readDb();
  const idx = db.orders.findIndex((o) => String(o.id) === orderId);
  if (idx >= 0) {
    db.orders[idx] = { ...db.orders[idx], ...updates };
    writeDb(db);
    if (!updatedOrder) updatedOrder = db.orders[idx];
  }

  if (!updatedOrder) {
    return res.status(404).json({ success: false, message: 'Order not found.' });
  }

  res.json({ success: true, order: updatedOrder });
});

// DELETE /api/orders/:id - Delete order (Admin)
router.delete('/:id', async (req, res) => {
  const orderId = String(req.params.id || '').trim();

  if (isMongoConnected()) {
    try {
      await Order.deleteOne({ id: orderId });
    } catch {
      // Non-blocking
    }
  }

  const db = readDb();
  const before = db.orders.length;
  db.orders = db.orders.filter((o) => String(o.id) !== orderId);
  writeDb(db);

  res.json({
    success: true,
    deletedCount: before - db.orders.length,
    message: 'Order deleted successfully.',
  });
});

module.exports = router;
