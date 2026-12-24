let mongoose = null;
try {
  mongoose = require('mongoose');
} catch (e) {
  mongoose = null;
}

// The one document that says which sections and slides are hidden, and the order of each page's sections
if (!mongoose) {
  module.exports = {};
} else {
  const siteLayoutSchema = new mongoose.Schema({
    key: { type: String, default: 'main', unique: true },
    hidden: { type: [String], default: [] },
    orders: { type: mongoose.Schema.Types.Mixed, default: {} }
  }, {
    timestamps: true,
    minimize: false
  });

  module.exports = mongoose.models.SiteLayout || mongoose.model('SiteLayout', siteLayoutSchema);
}
