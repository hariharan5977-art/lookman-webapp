let mongoose = null;
try {
  mongoose = require('mongoose');
} catch {
  mongoose = null;
}

if (!mongoose) {
  module.exports = {};
} else {
  const orderItemSchema = new mongoose.Schema({
    productId: { type: String, required: true },
    productCode: { type: String, default: '' },
    name: { type: String, required: true },
    category: { type: String, default: 'CCTV' },
    image: { type: String, default: '/color_on_bullet_hd.png' },
    unitPrice: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
    lineTotal: { type: Number, required: true }
  }, { _id: false });

  const orderSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true, index: true },
    receipt: { type: String, default: '' },
    customer: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, trim: true, lowercase: true },
      phone: { type: String, required: true, trim: true },
      company: { type: String, default: '', trim: true },
      gstin: { type: String, default: '', trim: true, uppercase: true },
      address: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, default: 'Tamil Nadu', trim: true },
      pincode: { type: String, required: true, trim: true }
    },
    items: [orderItemSchema],
    pricing: {
      subtotal: { type: Number, required: true },
      gstRate: { type: Number, default: 18 },
      cgst: { type: Number, default: 0 },
      sgst: { type: Number, default: 0 },
      igst: { type: Number, default: 0 },
      gstAmount: { type: Number, required: true },
      shipping: { type: Number, default: 0 },
      freeShippingThreshold: { type: Number, default: 5000 },
      grandTotal: { type: Number, required: true },
      currency: { type: String, default: 'INR' }
    },
    payment: {
      provider: { type: String, default: 'razorpay' },
      mode: { type: String, enum: ['live', 'test'], default: 'test' },
      method: { type: String, default: 'upi' },
      status: { type: String, enum: ['created', 'paid', 'failed'], default: 'created' },
      razorpayOrderId: { type: String, default: '', index: true },
      razorpayPaymentId: { type: String, default: '' },
      razorpaySignature: { type: String, default: '' },
      failureReason: { type: String, default: '' },
      verifiedAt: { type: Date }
    },
    orderStatus: {
      type: String,
      enum: ['pending_payment', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'],
      default: 'pending_payment'
    },
    trackingNumber: { type: String, default: '', trim: true },
    courierName: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  });

  module.exports = mongoose.models.Order || mongoose.model('Order', orderSchema);
}
