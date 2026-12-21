let mongoose = null;
try {
  mongoose = require('mongoose');
} catch (e) {
  mongoose = null;
}

if (!mongoose) {
  module.exports = {};
} else {
  const bannerSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true, index: true },
    title: { type: String, default: '' },
    image: { type: String, required: true }
  }, {
    timestamps: true
  });

  module.exports = mongoose.models.Banner || mongoose.model('Banner', bannerSchema);
}
