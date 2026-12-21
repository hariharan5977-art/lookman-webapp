let mongoose = null;
try {
  mongoose = require('mongoose');
} catch (e) {
  mongoose = null;
}

if (!mongoose) {
  module.exports = {};
} else {
  const brandSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    logo: { type: String, default: '' },
    categories: [{ _id: false, name: String, subcategories: [String] }]
  }, {
    timestamps: true
  });

  module.exports = mongoose.models.Brand || mongoose.model('Brand', brandSchema);
}
