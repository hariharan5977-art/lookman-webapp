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

// "Update Matching Models": a row takes over the id of the product with the same brand and code.
// A code the datasheet reader had to guess never matches, because it could be any camera.
function matchUpdates(rows, incoming, existing) {
  const matches = {}; // imported id -> existing id
  const claimed = new Set();
  const updated = rows.map((row, i) => {
    if (incoming[i].codeGuessed) return row;
    const match = existing.find(e => codeKey(e) === codeKey(row) && !claimed.has(String(e.id)));
    if (!match) return row;
    claimed.add(String(match.id));
    matches[row.id] = String(match.id);
    return withoutBlanks({ ...row, id: String(match.id) });
  });
  return { rows: updated, matches };
}

module.exports = { matchUpdates, codeKey };
