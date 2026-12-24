let mongoose = null;
try {
  mongoose = require('mongoose');
} catch (e) {
  mongoose = null;
}

// One edited line of text on the website: wherever the site shows `from`, it shows `to`
if (!mongoose) {
  module.exports = {};
} else {
  const siteTextSchema = new mongoose.Schema({
    from: { type: String, required: true, unique: true, index: true },
    to: { type: String, required: true }
  }, {
    timestamps: true
  });

  module.exports = mongoose.models.SiteText || mongoose.model('SiteText', siteTextSchema);
}
