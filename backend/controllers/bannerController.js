const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Banner = require('../models/Banner');
const { isMongoConnected, writeLocalDb } = require('../config/db');

const DB_PATH = path.join(__dirname, '../data/db.json');
const MAX_BANNERS = 10;
// The home page has a slider of up to MAX_BANNERS pictures; every other page has one banner picture
const PAGES = ['home', 'catalog', 'solutions', 'brands', 'contact', 'about'];
// Pictures saved before pages existed have no page and belong to the home page
const pageFilter = (page) => (page === 'home' ? { $or: [{ page: 'home' }, { page: { $exists: false } }] } : { page });
const isOnPage = (banner, page) => (banner.page || 'home') === page;
// Raster images only: an SVG served from this site could run script
const IMAGE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/;

// Banners live in MongoDB, or in db.json when there is no database. They are never
// seeded from db.json at startup, so a deleted banner cannot come back.
const readDb = () => (fs.existsSync(DB_PATH) ? JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) : {});
const writeBanners = (banners) => writeLocalDb(DB_PATH, { ...readDb(), banners });

// Returns an error message, or '' when the banner is acceptable
function validateBanner({ title, image }, count) {
  if (count >= MAX_BANNERS) return `Up to ${MAX_BANNERS} banners can be shown. Delete one first.`;
  if (title.length > 120) return 'The description can be up to 120 characters.';
  if (!IMAGE.test(image) || image.length > 2800000) return 'Banner must be a JPG, PNG or WebP image under 2 MB.';
  return '';
}

exports.validateBanner = validateBanner;
exports.PAGES = PAGES;
exports.IMAGE = IMAGE;

// The pictures are left out of the list; each one is fetched from its own address
exports.getBanners = async (req, res) => {
  const page = String(req.query.page || 'home');
  if (!PAGES.includes(page)) return res.status(400).json({ success: false, message: 'Unknown page.' });
  try {
    const banners = isMongoConnected()
      ? await Banner.find(pageFilter(page), 'id title').sort({ createdAt: 1 }).lean()
      : (readDb().banners || []).filter(b => isOnPage(b, page));
    // The page is repeated on each picture so a page can tell the answer is really about it
    res.json({ success: true, banners: banners.map(({ id, title }) => ({ id, title, page })) });
  } catch (err) {
    console.error('Banner list failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not load the banners.' });
  }
};

exports.getBannerImage = async (req, res) => {
  try {
    const banner = isMongoConnected()
      ? await Banner.findOne({ id: req.params.id }).lean()
      : (readDb().banners || []).find(b => b.id === req.params.id);
    const match = banner && IMAGE.exec(banner.image);
    if (!match) return res.status(404).end();
    // An id is never reused for another picture, so browsers may keep it
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.type(match[1]).send(Buffer.from(match[2], 'base64'));
  } catch (err) {
    console.error('Banner image failed:', err.message);
    res.status(500).end();
  }
};

exports.createBanner = async (req, res) => {
  const banner = {
    id: crypto.randomUUID(),
    page: String(req.body.page || 'home'),
    title: String(req.body.title || '').trim(),
    image: String(req.body.image || '')
  };
  if (!PAGES.includes(banner.page)) return res.status(400).json({ success: false, message: 'Unknown page.' });
  // A page other than home shows one picture: a new one replaces the old
  const replaces = banner.page !== 'home';
  try {
    const count = replaces ? 0
      : isMongoConnected() ? await Banner.countDocuments(pageFilter('home'))
      : (readDb().banners || []).filter(b => isOnPage(b, 'home')).length;
    const error = validateBanner(banner, count);
    if (error) return res.status(400).json({ success: false, message: error });

    if (isMongoConnected()) {
      await Banner.create(banner);
      if (replaces) await Banner.deleteMany({ page: banner.page, id: { $ne: banner.id } });
    } else {
      const kept = (readDb().banners || []).filter(b => !(replaces && isOnPage(b, banner.page)));
      writeBanners([...kept, banner]);
    }
    res.status(201).json({ success: true, banner: { id: banner.id, page: banner.page, title: banner.title } });
  } catch (err) {
    console.error('Banner save failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not save the banner.' });
  }
};

exports.deleteBanner = async (req, res) => {
  try {
    let removed;
    if (isMongoConnected()) {
      removed = (await Banner.deleteOne({ id: req.params.id })).deletedCount > 0;
    } else {
      const banners = readDb().banners || [];
      removed = banners.some(b => b.id === req.params.id);
      if (removed) writeBanners(banners.filter(b => b.id !== req.params.id));
    }
    if (!removed) return res.status(404).json({ success: false, message: 'Banner not found.' });
    res.json({ success: true });
  } catch (err) {
    console.error('Banner delete failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not delete the banner.' });
  }
};
