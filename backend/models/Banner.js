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
    // Which page shows it. Pictures saved before this field existed belong to the home page.
    page: { type: String, default: 'home' },
    title: { type: String, default: '' },
    image: { type: String, required: true }
  }, {
    timestamps: true
  });

  module.exports = mongoose.models.Banner || mongoose.model('Banner', bannerSchema);
}
