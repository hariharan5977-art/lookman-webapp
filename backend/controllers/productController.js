const fs = require('fs');
const path = require('path');
const Product = require('../models/Product');
const Category = require('../models/Category');
const DeletedItem = require('../models/DeletedItem');
const { isMongoConnected, writeLocalDb } = require('../config/db');
const { matchUpdates, codeKey } = require('../services/importMatch');

const DB_PATH = path.join(__dirname, '../data/db.json');

function readDb() {
  if (!fs.existsSync(DB_PATH)) return { products: [], categories: [], deletedProductIds: [] };
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

const writeDb = (data) => writeLocalDb(DB_PATH, data);

// Every visitor loads the product list, so it only marks a stored PDF; /:id/datasheet serves the file
const STORED_PDF = 'data:application/pdf;base64,';
const withoutPdfData = p => String(p.datasheetPdf || '').startsWith(STORED_PDF) ? { ...p, datasheetPdf: STORED_PDF } : p;

// GET /api/products
exports.getProducts = async (req, res) => {
  const { category, search, subcategory } = req.query;

  if (isMongoConnected()) {
    try {
      const filter = {};

      if (category) {
        const catRegex = new RegExp(category, 'i');
        filter.$or = [{ category: catRegex }, { categories: catRegex }];
      }

      if (subcategory) {
        const subRegex = new RegExp(subcategory, 'i');
        filter.$or = [...(filter.$or || []), { categories: subRegex }, { name: subRegex }];
      }

      if (search) {
        const qRegex = new RegExp(search.trim(), 'i');
        filter.$or = [
          ...(filter.$or || []),
          { name: qRegex },
          { slug: qRegex },
          { model: qRegex },
          { productCode: qRegex },
          { category: qRegex },
          { description: qRegex }
        ];
      }

      const [mongoProducts, deletedDocs] = await Promise.all([
        // The PDFs stay in the database: fetching them for a list is slow, and sorting them
        // passes MongoDB's 32 MB limit, which made the whole list fall back to db.json
        Product.aggregate([
          { $match: filter },
          { $set: { datasheetPdf: { $cond: [
            { $eq: [{ $substrBytes: [{ $ifNull: ['$datasheetPdf', ''] }, 0, STORED_PDF.length] }, STORED_PDF] },
            STORED_PDF,
            { $ifNull: ['$datasheetPdf', ''] }
          ] } } },
          { $sort: { createdAt: -1 } }
        ]),
        DeletedItem.find({ type: 'product' }).lean()
      ]);

      const deletedIds = deletedDocs.map(d => d.identifier.toLowerCase());
      const filtered = mongoProducts.filter(p => {
        const pId = String(p.id || '').toLowerCase();
        return !deletedIds.includes(pId);
      });

      return res.json({
        success: true,
        source: 'mongodb',
        count: filtered.length,
        products: filtered,
        deletedProductIds: deletedIds
      });
    } catch (err) {
      console.warn('MongoDB query fallback to local:', err.message);
    }
  }

  const db = readDb();
  let products = db.products || [];

  if (category) {
    const catLower = category.toLowerCase();
    products = products.filter(p =>
      (p.category && p.category.toLowerCase().includes(catLower)) ||
      (p.categories && p.categories.some(c => c.toLowerCase().includes(catLower)))
    );
  }

  if (subcategory) {
    const subLower = subcategory.toLowerCase();
    products = products.filter(p =>
      (p.categories && p.categories.some(c => c.toLowerCase().includes(subLower))) ||
      (p.name && p.name.toLowerCase().includes(subLower))
    );
  }

  if (search) {
    const q = search.toLowerCase().trim();
    products = products.filter(p =>
      (p.name && p.name.toLowerCase().includes(q)) ||
      (p.slug && p.slug.toLowerCase().includes(q)) ||
      (p.model && p.model.toLowerCase().includes(q)) ||
      (p.category && p.category.toLowerCase().includes(q)) ||
      (p.description && p.description.toLowerCase().includes(q))
    );
  }

  res.json({
    success: true,
    source: 'local_db',
    count: products.length,
    products: products.map(withoutPdfData),
    deletedProductIds: db.deletedProductIds || []
  });
};

// GET /api/products/categories
exports.getCategories = async (req, res) => {
  if (isMongoConnected()) {
    try {
      const categories = await Category.find().lean();
      if (categories && categories.length > 0) {
        return res.json({ success: true, source: 'mongodb', categories });
      }
    } catch (e) {}
  }
  const db = readDb();
  res.json({ success: true, source: 'local_db', categories: db.categories || [] });
};

// GET /api/products/datasheet-download
exports.downloadDatasheetRedirect = (req, res) => {
  const rawUrl = (req.query.url || '').trim();
  if (!rawUrl) {
    return res.status(400).json({ success: false, message: 'url query parameter is required' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return res.status(400).json({ success: false, message: 'Invalid datasheet URL' });
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return res.status(400).json({ success: false, message: 'Unsupported datasheet URL protocol' });
  }

  const driveMatch = rawUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
                     rawUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
                     rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);

  if (driveMatch && driveMatch[1]) {
    const fileId = driveMatch[1];
    const directUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
    return res.redirect(302, directUrl);
  }

  return res.redirect(302, parsedUrl.toString());
};

// GET /api/products/:id/datasheet
exports.downloadProductDatasheetPdf = async (req, res) => {
  const param = req.params.id;
  let product = null;

  if (isMongoConnected()) {
    try {
      product = await Product.findOne({
        $or: [
          { id: param },
          { slug: param.toLowerCase() },
          { model: param }
        ]
      }).lean();
    } catch (err) {
      console.warn('MongoDB datasheet lookup fallback to local:', err.message);
    }
  }

  if (!product) {
    const db = readDb();
    product = (db.products || []).find(p =>
      p.id === param ||
      p.slug === param.toLowerCase() ||
      p.model === param
    );
  }

  if (!product || !product.datasheetPdf) {
    return res.status(404).json({ success: false, message: 'Product datasheet not found' });
  }

  const dataUriMatch = String(product.datasheetPdf).match(
    /^data:application\/pdf;base64,([A-Za-z0-9+/]+={0,2})$/
  );
  const pdfBase64 = dataUriMatch ? dataUriMatch[1] : String(product.datasheetPdf);
  const pdfBuffer = Buffer.from(pdfBase64, 'base64');
  if (pdfBuffer.length < 5 || pdfBuffer.toString('ascii', 0, 5) !== '%PDF-') {
    return res.status(422).json({ success: false, message: 'Stored datasheet is not a valid PDF' });
  }

  const fileName = path.basename(product.datasheetPdfName || `${product.model || product.id}_datasheet.pdf`)
    .replace(/[\r\n"]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', pdfBuffer.length);
  return res.send(pdfBuffer);
};

// GET /api/products/:id
exports.getProductById = async (req, res) => {
  const param = req.params.id;

  if (isMongoConnected()) {
    try {
      const p = await Product.findOne({
        $or: [
          { id: param },
          { slug: param.toLowerCase() },
          { model: param }
        ]
      }).lean();
      if (p) return res.json({ success: true, source: 'mongodb', product: p });
    } catch (e) {}
  }

  const db = readDb();
  const product = (db.products || []).find(p => p.id == param || p.slug === param || p.model === param);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }
  res.json({ success: true, source: 'local_db', product });
};

// POST /api/products
exports.createProduct = async (req, res) => {
  const { name, category, image, description, price, specs } = req.body;
  if (!name || !category) {
    return res.status(400).json({ success: false, message: 'Name and category are required' });
  }

  const modelCode = (req.body.productCode || req.body.model || name).trim();
  const pId = String(req.body.id || Date.now());
  const newProduct = {
    id: pId,
    name: name.trim(),
    model: modelCode,
    productCode: modelCode,
    slug: (req.body.slug || modelCode).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    category,
    categories: Array.isArray(req.body.categories) ? req.body.categories : [category],
    price: parseFloat(price) || 0,
    brand: req.body.brand || 'Color On',
    image: image || '/color_on_bullet_hd.png',
    title: req.body.title || `${name} surveillance hardware.`,
    description: description || `${name} surveillance hardware.`,
    fullText: req.body.fullText || '',
    driveLink: req.body.driveLink || '',
    datasheetPdf: req.body.datasheetPdf || req.body.driveLink || '',
    datasheetPdfName: req.body.datasheetPdfName || `${modelCode}_datasheet.pdf`,
    keyFeatures: req.body.keyFeatures || [],
    functions: req.body.functions || {},
    specs: specs || {
      resolution: '1080P Full HD',
      nightVision: 'IR Night Vision 20m',
      casing: 'IP67 Weatherproof',
      audio: 'Built-in Mic',
      power: '12V DC'
    }
  };

  if (isMongoConnected()) {
    try {
      await Product.findOneAndUpdate({ id: pId }, newProduct, { upsert: true, new: true });
      await DeletedItem.deleteMany({ type: 'product', identifier: pId.toLowerCase() });
    } catch (err) {
      console.warn('MongoDB create product note:', err.message);
    }
  }

  const db = readDb();
  db.products = db.products || [];
  db.deletedProductIds = db.deletedProductIds || [];
  const ident = [pId.toLowerCase()];
  db.deletedProductIds = db.deletedProductIds.filter(d => !ident.includes(String(d).toLowerCase()));
  db.products.unshift(newProduct);
  writeDb(db);

  res.status(201).json({ success: true, product: newProduct });
};

// POST /api/products/bulk
exports.bulkImportProducts = async (req, res) => {
  const { products: incomingProducts, mode } = req.body;
  if (!incomingProducts || !Array.isArray(incomingProducts) || incomingProducts.length === 0) {
    return res.status(400).json({ success: false, message: 'Valid products array is required' });
  }

  let normalizedList = incomingProducts.map((p, idx) => {
    const name = (p.name || p.model || `Product-${idx + 1}`).trim();
    const model = (p.productCode || p.model || name).trim();
    const category = p.category || 'HD Analog Cameras';
    const pId = String(p.id || (Date.now() + idx));
    return {
      id: pId,
      name,
      model,
      productCode: model,
      brand: p.brand || 'Color On',
      slug: (p.slug || model || name).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      category,
      categories: Array.isArray(p.categories) ? p.categories : [category],
      price: parseFloat(p.price) || 0,
      image: p.image || '/color_on_bullet_hd.png',
      title: p.title || `${name} surveillance hardware.`,
      description: p.description || `${name} surveillance hardware.`,
      fullText: p.fullText || '',
      driveLink: p.driveLink || '',
      datasheetPdf: p.datasheetPdf || p.driveLink || '',
      datasheetPdfName: p.datasheetPdfName || `${model}_datasheet.pdf`,
      keyFeatures: p.keyFeatures || [],
      functions: p.functions || {},
      specs: p.specs || {
        resolution: p.resolution || '1080P Full HD',
        nightVision: p.nightVision || '10-20m LED / IR',
        casing: p.casing || 'IP67 Weatherproof',
        audio: p.audio || 'Built-in Mic',
        power: p.power || '12V DC',
        sensor: p.sensor || '1/2.8" CMOS'
      }
    };
  });

  // 'replace' only replaces the brands being imported, never the other brands' products
  const importedBrands = [...new Set(normalizedList.map(p => p.brand))];

  let matches = {};
  if (mode === 'update') {
    let existing = readDb().products || [];
    if (isMongoConnected()) {
      try {
        existing = await Product.find({}, 'id brand model productCode specs').lean();
      } catch (err) {
        // Carrying on would add duplicates instead of updating
        return res.status(500).json({ success: false, message: 'Could not read the current products. Nothing was imported.' });
      }
    }
    ({ rows: normalizedList, matches } = matchUpdates(normalizedList, incomingProducts, existing));
  }
  const updatedIds = new Set(Object.values(matches));

  if (isMongoConnected()) {
    try {
      if (mode === 'replace') {
        await Product.deleteMany({ brand: { $in: importedBrands } });
      }
      for (const p of normalizedList) {
        // an updated row is partial, so it must never create a record
        await Product.findOneAndUpdate({ id: p.id }, p, { upsert: !updatedIds.has(p.id) });
      }
      const idsToClear = normalizedList.map(p => p.id.toLowerCase());
      await DeletedItem.deleteMany({ type: 'product', identifier: { $in: idsToClear } });
    } catch (err) {
      console.warn('MongoDB bulk import failed:', err.message);
      return res.status(500).json({ success: false, message: `Could not save to the database: ${err.message}` });
    }
  }

  const db = readDb();
  db.products = db.products || [];
  db.deletedProductIds = db.deletedProductIds || [];
  const importedIdentifiers = new Set(normalizedList.map(p => String(p.id).toLowerCase()));
  db.deletedProductIds = db.deletedProductIds.filter(d => !importedIdentifiers.has(String(d).toLowerCase()));

  if (mode === 'replace') {
    db.products = [...normalizedList, ...db.products.filter(p => !importedBrands.includes(p.brand || 'Color On'))];
  } else {
    normalizedList.forEach(np => {
      const updating = updatedIds.has(np.id);
      const existingIdx = db.products.findIndex(ep =>
        String(ep.id) === String(np.id) || (updating && codeKey(ep) === codeKey(np))
      );
      if (existingIdx >= 0) {
        db.products[existingIdx] = { ...db.products[existingIdx], ...np };
      } else if (!updating) {
        // an updated row is partial, so it is never stored as a product of its own
        db.products.unshift(np);
      }
    });
  }
  writeDb(db);

  res.status(201).json({
    success: true,
    count: normalizedList.length,
    matches,
    message: `Successfully imported ${normalizedList.length} products.`
  });
};

// PUT & PATCH /api/products/:id
exports.updateProduct = async (req, res) => {
  const param = String(req.params.id).trim();
  const paramLower = param.toLowerCase();
  const updates = req.body;
  // the edit form sends the list's marker back when the PDF was not changed
  if (updates.datasheetPdf === STORED_PDF) delete updates.datasheetPdf;

  let updatedProduct = null;

  if (isMongoConnected()) {
    try {
      const modelCode = (updates.productCode || updates.model || param).trim();
      updatedProduct = await Product.findOneAndUpdate(
        {
          $or: [
            { id: param },
            { slug: paramLower },
            { model: paramLower },
            { name: paramLower }
          ]
        },
        {
          $set: {
            ...updates,
            model: modelCode,
            productCode: modelCode
          }
        },
        { new: true, upsert: false }
      ).lean();
    } catch (err) {
      console.warn('MongoDB update product failed:', err.message);
      return res.status(500).json({ success: false, message: `Could not save to the database: ${err.message}` });
    }
  }

  const db = readDb();
  db.products = db.products || [];
  const index = db.products.findIndex(p =>
    String(p.id) === param ||
    (p.slug && p.slug.toLowerCase() === paramLower) ||
    (p.model && p.model.toLowerCase() === paramLower) ||
    (p.name && p.name.toLowerCase() === paramLower)
  );

  if (index >= 0) {
    const current = db.products[index];
    const modelCode = (updates.productCode || updates.model || current.productCode || current.model || current.name).trim();
    const localUpdated = {
      ...current,
      ...updates,
      id: current.id,
      name: updates.name || current.name,
      model: modelCode,
      productCode: modelCode,
      driveLink: updates.driveLink !== undefined ? updates.driveLink : (current.driveLink || ''),
      datasheetPdf: updates.datasheetPdf !== undefined ? updates.datasheetPdf : (current.datasheetPdf || ''),
      datasheetPdfName: updates.datasheetPdfName !== undefined ? updates.datasheetPdfName : (current.datasheetPdfName || `${modelCode}_datasheet.pdf`),
      specs: { ...(current.specs || {}), ...(updates.specs || {}) }
    };
    db.products[index] = localUpdated;
    writeDb(db);
    if (!updatedProduct) updatedProduct = localUpdated;
  }

  if (!updatedProduct) {
    return res.status(404).json({ success: false, message: 'Product not found to update' });
  }

  res.json({ success: true, product: updatedProduct, message: 'Product updated successfully in database' });
};

// DELETE /api/products/:id
exports.deleteProduct = async (req, res) => {
  const param = String(req.params.id).trim();
  const paramLower = param.toLowerCase();

  if (isMongoConnected()) {
    try {
      const toDelete = await Product.find({
        $or: [
          { id: param },
          { slug: paramLower },
          { model: paramLower },
          { name: paramLower }
        ]
      }).lean();

      const aliasesToClear = toDelete.flatMap(p => [
        p.model,
        p.name,
        p.slug
      ]).filter(Boolean).map(value => String(value).toLowerCase());

      await Product.deleteMany({
        $or: [
          { id: param },
          { slug: paramLower },
          { model: paramLower },
          { name: paramLower }
        ]
      });

      if (aliasesToClear.length > 0) {
        await DeletedItem.deleteMany({
          type: 'product',
          identifier: { $in: aliasesToClear }
        });
      }

      const idsToAdd = toDelete.map(p => String(p.id || '').toLowerCase()).filter(Boolean);

      for (const idStr of [...new Set(idsToAdd)]) {
        await DeletedItem.findOneAndUpdate(
          { identifier: idStr },
          { type: 'product', identifier: idStr },
          { upsert: true }
        );
      }
    } catch (err) {
      console.warn('MongoDB delete product note:', err.message);
    }
  }

  const db = readDb();
  db.products = db.products || [];
  db.deletedProductIds = db.deletedProductIds || [];
  const initialLength = db.products.length;

  const matched = db.products.filter(p =>
    String(p.id) === param ||
    (p.slug && p.slug.toLowerCase() === paramLower) ||
    (p.model && p.model.toLowerCase() === paramLower) ||
    (p.name && p.name.toLowerCase() === paramLower)
  );

  const aliasesToClear = new Set(matched.flatMap(p => [
    p.model,
    p.name,
    p.slug
  ]).filter(Boolean).map(value => String(value).toLowerCase()));
  db.deletedProductIds = db.deletedProductIds.filter(
    id => !aliasesToClear.has(String(id).toLowerCase())
  );

  db.products = db.products.filter(p =>
    String(p.id) !== param &&
    (!p.slug || p.slug.toLowerCase() !== paramLower) &&
    (!p.model || p.model.toLowerCase() !== paramLower) &&
    (!p.name || p.name.toLowerCase() !== paramLower)
  );

  const idsToAdd = matched.map(p => String(p.id || '').toLowerCase()).filter(Boolean);

  [...new Set(idsToAdd)].forEach(item => {
    if (item && !db.deletedProductIds.includes(item)) {
      db.deletedProductIds.push(item);
    }
  });

  writeDb(db);

  res.json({
    success: true,
    deletedCount: initialLength - db.products.length,
    message: 'Product permanently removed from database'
  });
};
