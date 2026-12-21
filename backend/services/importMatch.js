const codeKey = (p) => {
  const code = String(p.productCode || p.model || '').trim().toLowerCase();
  return code && `${String(p.brand || 'Color On').toLowerCase()}|${code}`;
};

// Blank or filler fields in an updated row must not wipe what the product already has
const withoutBlanks = (row) => Object.fromEntries(Object.entries(row).filter(([key, value]) => !(
  value === '' ||
  (key === 'price' && !value) ||
  (key === 'datasheetPdfName' && !row.datasheetPdf) ||
  (key === 'image' && /^\/(color_on_|camera_unbranded)/.test(value)) ||
  (value && typeof value === 'object' && Object.keys(value).length === 0)
)));

// Only what the datasheet actually gave: blanks and the reader's filler (`filledIn`) leave stored values alone
function changesOnly(row, stored, filledIn) {
  const filler = new Set(filledIn);
  const patch = withoutBlanks(Object.fromEntries(Object.entries(row).filter(([key]) => !filler.has(key))));
  if (filler.has('category')) delete patch.categories;
  const specs = Object.fromEntries(Object.entries(row.specs || {}).filter(([key, value]) => value && !filler.has(key)));
  if (Object.keys(specs).length) patch.specs = { ...stored.specs, ...specs };
  else delete patch.specs;
  return { ...patch, id: String(stored.id) };
}

// "Update Matching Models": a row takes over the id of the product with the same brand and code.
// A code the datasheet reader had to guess never matches, because it could be any camera.
function matchUpdates(rows, incoming, existing) {
  const matches = {}; // imported id -> existing id
  const claimed = new Set();
  const updated = rows.map((row, i) => {
    // without the list there is no telling filler from data (an older page), so add rather than overwrite
    const { filledIn } = incoming[i];
    if (!Array.isArray(filledIn) || filledIn.includes('productCode')) return row;
    const match = existing.find(e => codeKey(e) === codeKey(row) && !claimed.has(String(e.id)));
    if (!match) return row;
    claimed.add(String(match.id));
    matches[row.id] = String(match.id);
    return changesOnly(row, match, filledIn);
  });
  return { rows: updated, matches };
}

module.exports = { matchUpdates, codeKey };
