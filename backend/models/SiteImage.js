let mongoose = null;
try {
  mongoose = require('mongoose');
} catch (e) {
  mongoose = null;
}

// One picture on the website swapped for another: wherever the site shows the picture at address
// `from`, it shows the picture saved here. `id` changes with each new upload, so browsers may keep it.
if (!mongoose) {
  module.exports = {};
} else {
  const siteImageSchema = new mongoose.Schema({
    from: { type: String, required: true, unique: true, index: true },
    id: { type: String, required: true, unique: true },
    image: { type: String, required: true }
  }, {
    timestamps: true
  });

  module.exports = mongoose.models.SiteImage || mongoose.model('SiteImage', siteImageSchema);
}
