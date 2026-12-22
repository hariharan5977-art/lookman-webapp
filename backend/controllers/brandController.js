const fs = require('fs');
const path = require('path');
const Brand = require('../models/Brand');
const { isMongoConnected, writeLocalDb } = require('../config/db');

const DB_PATH = path.join(__dirname, '../data/db.json');

const readDb = () => (fs.existsSync(DB_PATH) ? JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) : {});
const brandKey = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');

async function listBrands() {
  if (isMongoConnected()) {
    try {
      return await Brand.find().sort({ createdAt: 1 }).lean();
    } catch (err) {
      console.warn('MongoDB brand query fallback to local:', err.message);
    }
  }
  return readDb().brands || [];
}

// Returns an error message, or '' when the brand is acceptable
function validateBrand({ name, description, logo }, existing) {
  const key = brandKey(name);
  if (!key || name.length > 40) return 'Brand name is required (up to 40 characters, with letters or numbers).';
  if (!description || description.length > 2000) return 'Description is required (up to 2000 characters).';
  if (logo && (!/^data:image\/[a-z+.-]+;base64,/.test(logo) || logo.length > 1000000)) return 'Logo must be an image under 700 KB.';
  // The site hides every Secura product, so such a brand would never show anything
  if (key === 'secura') return 'Secura products are hidden by the website, so this brand cannot be added.';
  // Color On and Automation are built into the website
  if (key === 'coloron' || key === 'automation' || existing.some(b => brandKey(b.name) === key)) return 'This brand already exists.';
  return '';
}

exports.validateBrand = validateBrand;

// The site's menu routes these words to pages, so a category cannot use them
const RESERVED = ['all', 'products', 'catalog', 'home', 'admin', 'solutions', 'brands', 'about', 'contact', 'calculator'];
const goodName = (name) => name.length <= 60 && !name.includes('>');
const repeats = (names) => new Set(names.map(n => n.toLowerCase())).size !== names.length;

// Returns { categories } ready to store, or { error }
function cleanCategories(input = []) {
  if (!Array.isArray(input) || input.length > 30) return { error: 'A brand can have up to 30 categories.' };
  const categories = input.map(c => ({
    name: String(c?.name || '').trim(),
    subcategories: (Array.isArray(c?.subcategories) ? c.subcategories : []).map(s => String(s).trim()).filter(Boolean)
  }));
  for (const c of categories) {
    if (!c.name || !goodName(c.name)) return { error: 'Every category needs a name of up to 60 characters, without ">".' };
    if (RESERVED.includes(c.name.toLowerCase())) return { error: `"${c.name}" is used by the website menu. Choose another category name.` };
    if (c.subcategories.length > 30 || !c.subcategories.every(goodName)) return { error: `"${c.name}" allows up to 30 subcategories of up to 60 characters, without ">".` };
    if (repeats(c.subcategories)) return { error: `"${c.name}" lists a subcategory twice.` };
  }
  if (repeats(categories.map(c => c.name))) return { error: 'A category is listed twice.' };
  return { categories };
}

exports.cleanCategories = cleanCategories;

exports.getBrands = async (req, res) => {
  res.json({ success: true, brands: await listBrands() });
};

exports.createBrand = async (req, res) => {
  const brand = {
    name: String(req.body.name || '').trim(),
    description: String(req.body.description || '').trim(),
    logo: String(req.body.logo || '')
  };
  const { categories, error: categoryError } = cleanCategories(req.body.categories);
  const error = validateBrand(brand, await listBrands()) || categoryError;
  if (error) return res.status(400).json({ success: false, message: error });
  brand.categories = categories;
  brand.id = brand.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  if (isMongoConnected()) {
    try {
      await Brand.create(brand);
    } catch (err) {
      console.error('MongoDB create brand failed:', err.message);
      return res.status(500).json({ success: false, message: 'Could not save the brand to the database.' });
    }
  }

  const db = readDb();
  db.brands = [...(db.brands || []), brand];
  writeLocalDb(DB_PATH, db);
  res.status(201).json({ success: true, brand });
};

// The name stays: products belong to a brand by its name
exports.updateBrand = async (req, res) => {
  const existing = (await listBrands()).find(b => b.id === req.params.id);
  if (!existing) return res.status(404).json({ success: false, message: 'Brand not found.' });
  // A field that was not sent keeps its stored value
  const changes = {
    description: String(req.body.description ?? existing.description).trim(),
    logo: String(req.body.logo ?? existing.logo ?? '')
  };
  const { categories, error: categoryError } = cleanCategories(req.body.categories ?? existing.categories);
  const error = validateBrand({ name: existing.name, ...changes }, []) || categoryError;
  if (error) return res.status(400).json({ success: false, message: error });
  changes.categories = categories;

  if (isMongoConnected()) {
    try {
      await Brand.updateOne({ id: existing.id }, { $set: changes });
    } catch (err) {
      console.error('MongoDB brand update failed:', err.message);
      return res.status(500).json({ success: false, message: 'Could not save the brand to the database.' });
    }
  }

  const db = readDb();
  db.brands = (db.brands || []).map(b => (b.id === existing.id ? { ...b, ...changes } : b));
  writeLocalDb(DB_PATH, db);
  res.json({ success: true, brand: { ...existing, ...changes } });
};
