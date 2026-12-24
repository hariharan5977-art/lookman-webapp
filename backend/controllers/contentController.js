const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const SiteText = require('../models/SiteText');
const SiteImage = require('../models/SiteImage');
const SiteLayout = require('../models/SiteLayout');
const { IMAGE } = require('./bannerController');
const { isMongoConnected, writeLocalDb } = require('../config/db');

const DB_PATH = path.join(__dirname, '../data/db.json');
const MAX_TEXTS = 3000;
const MAX_IMAGES = 200;

// What the admin changed on the website lives in MongoDB, or in db.json when there is no database.
// It is never seeded from db.json at startup, so something that was reset cannot come back.
const readDb = () => (fs.existsSync(DB_PATH) ? JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) : {});
const writeDb = (key, value) => writeLocalDb(DB_PATH, { ...readDb(), [key]: value });

// Each validator returns an error message, or '' when the change is acceptable
function validateText({ from, to }) {
  if (typeof from !== 'string' || typeof to !== 'string') return 'The original and the new text are both needed.';
  if (!from.trim() || from.length > 500) return 'The original text must be 1 to 500 characters.';
  if (!to.trim()) return 'The new text cannot be empty. Use "Reset to original" to go back.';
  if (to.length > 2000) return 'The new text can be up to 2000 characters.';
  return '';
}

// `from` is the picture's address in the page. A picture without a fixed address (one stored inside
// the page itself) cannot be recognised again, so it cannot be replaced.
function validateImage({ from, image }) {
  if (typeof from !== 'string' || !from.trim() || from.length > 500 || /^(data|blob):/i.test(from)) {
    return 'This picture has no fixed address, so it cannot be replaced here.';
  }
  // Raster images only: an SVG served from this site could run script
  if (typeof image !== 'string' || !IMAGE.test(image) || image.length > 2800000) return 'The picture must be a JPG, PNG or WebP image under 2 MB.';
  return '';
}

const isIds = (list, max) => Array.isArray(list) && list.length <= max && list.every(id => typeof id === 'string' && id.length > 0 && id.length <= 200);

function validateLayout({ hidden, orders } = {}) {
  if (!isIds(hidden, 200)) return 'The list of hidden items is not valid.';
  if (!orders || typeof orders !== 'object' || Array.isArray(orders)) return 'The section order is not valid.';
  const pages = Object.keys(orders);
  if (pages.length > 30 || !pages.every(page => /^[a-z0-9-]{1,40}$/.test(page) && isIds(orders[page], 100))) return 'The section order is not valid.';
  return '';
}

exports.validateText = validateText;
exports.validateImage = validateImage;
exports.validateLayout = validateLayout;

// Everything a page needs to show the admin's changes. The pictures are left out; each is fetched from its own address.
exports.getContent = async (req, res) => {
  try {
    let texts, images, layout;
    if (isMongoConnected()) {
      [texts, images, layout] = await Promise.all([
        SiteText.find({}, 'from to -_id').lean(),
        SiteImage.find({}, 'from id -_id').lean(),
        SiteLayout.findOne({ key: 'main' }, 'hidden orders -_id').lean()
      ]);
    } else {
      const db = readDb();
      texts = db.siteTexts || [];
      images = db.siteImages || [];
      layout = db.siteLayout;
    }
    // Visitors must see a change as soon as it is saved
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      success: true,
      texts: texts.map(({ from, to }) => ({ from, to })),
      images: images.map(({ from, id }) => ({ from, id })),
      layout: { hidden: layout?.hidden || [], orders: layout?.orders || {} }
    });
  } catch (err) {
    console.error('Site content failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not load the site content.' });
  }
};

// Saving the original text again is the same as resetting it
exports.saveText = async (req, res) => {
  const edit = { from: String(req.body.from ?? '').trim(), to: String(req.body.to ?? '').trim() };
  try {
    if (edit.to === edit.from) return exports.resetText({ query: { from: edit.from } }, res);
    const error = validateText(edit);
    if (error) return res.status(400).json({ success: false, message: error });

    if (isMongoConnected()) {
      if (!(await SiteText.exists({ from: edit.from })) && await SiteText.countDocuments() >= MAX_TEXTS) {
        return res.status(400).json({ success: false, message: `Up to ${MAX_TEXTS} texts can be edited.` });
      }
      await SiteText.findOneAndUpdate({ from: edit.from }, edit, { upsert: true });
    } else {
      const texts = readDb().siteTexts || [];
      const others = texts.filter(t => t.from !== edit.from);
      if (others.length === texts.length && texts.length >= MAX_TEXTS) {
        return res.status(400).json({ success: false, message: `Up to ${MAX_TEXTS} texts can be edited.` });
      }
      writeDb('siteTexts', [...others, edit]);
    }
    res.json({ success: true, text: edit });
  } catch (err) {
    console.error('Site text save failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not save the text.' });
  }
};

exports.resetText = async (req, res) => {
  const from = String(req.query.from || '').trim();
  try {
    if (!from) return res.status(400).json({ success: false, message: 'The original text is needed.' });
    if (isMongoConnected()) {
      await SiteText.deleteOne({ from });
    } else {
      writeDb('siteTexts', (readDb().siteTexts || []).filter(t => t.from !== from));
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Site text reset failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not reset the text.' });
  }
};

exports.getImage = async (req, res) => {
  try {
    const found = isMongoConnected()
      ? await SiteImage.findOne({ id: req.params.id }).lean()
      : (readDb().siteImages || []).find(i => i.id === req.params.id);
    const match = found && IMAGE.exec(found.image);
    if (!match) return res.status(404).end();
    // An id is never reused for another picture, so browsers may keep it
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.type(match[1]).send(Buffer.from(match[2], 'base64'));
  } catch (err) {
    console.error('Site image failed:', err.message);
    res.status(500).end();
  }
};

exports.saveImage = async (req, res) => {
  const edit = { from: String(req.body.from ?? '').trim(), image: String(req.body.image ?? ''), id: crypto.randomUUID() };
  try {
    const error = validateImage(edit);
    if (error) return res.status(400).json({ success: false, message: error });

    if (isMongoConnected()) {
      if (!(await SiteImage.exists({ from: edit.from })) && await SiteImage.countDocuments() >= MAX_IMAGES) {
        return res.status(400).json({ success: false, message: `Up to ${MAX_IMAGES} pictures can be replaced.` });
      }
      await SiteImage.findOneAndUpdate({ from: edit.from }, edit, { upsert: true });
    } else {
      const images = readDb().siteImages || [];
      const others = images.filter(i => i.from !== edit.from);
      if (others.length === images.length && images.length >= MAX_IMAGES) {
        return res.status(400).json({ success: false, message: `Up to ${MAX_IMAGES} pictures can be replaced.` });
      }
      writeDb('siteImages', [...others, edit]);
    }
    res.json({ success: true, image: { from: edit.from, id: edit.id } });
  } catch (err) {
    console.error('Site image save failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not save the picture.' });
  }
};

exports.resetImage = async (req, res) => {
  const from = String(req.query.from || '').trim();
  try {
    if (!from) return res.status(400).json({ success: false, message: 'The original picture is needed.' });
    if (isMongoConnected()) {
      await SiteImage.deleteOne({ from });
    } else {
      writeDb('siteImages', (readDb().siteImages || []).filter(i => i.from !== from));
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Site image reset failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not put the original picture back.' });
  }
};

// The whole layout is sent each time, so the saved layout is always exactly what the admin sees
exports.saveLayout = async (req, res) => {
  const layout = { hidden: req.body.hidden, orders: req.body.orders };
  try {
    const error = validateLayout(layout);
    if (error) return res.status(400).json({ success: false, message: error });
    if (isMongoConnected()) await SiteLayout.findOneAndUpdate({ key: 'main' }, layout, { upsert: true });
    else writeDb('siteLayout', layout);
    res.json({ success: true, layout });
  } catch (err) {
    console.error('Site layout save failed:', err.message);
    res.status(500).json({ success: false, message: 'Could not save the layout.' });
  }
};
