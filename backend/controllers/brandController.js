const fs = require('fs');
const path = require('path');
const Brand = require('../models/Brand');
const { isMongoConnected } = require('../config/db');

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
  if (key === 'coloron' || existing.some(b => brandKey(b.name) === key)) return 'This brand already exists.';
  return '';
}

exports.validateBrand = validateBrand;

exports.getBrands = async (req, res) => {
  res.json({ success: true, brands: await listBrands() });
};

exports.createBrand = async (req, res) => {
  const brand = {
    name: String(req.body.name || '').trim(),
    description: String(req.body.description || '').trim(),
    logo: String(req.body.logo || '')
  };
  const error = validateBrand(brand, await listBrands());
  if (error) return res.status(400).json({ success: false, message: error });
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
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  res.status(201).json({ success: true, brand });
};
