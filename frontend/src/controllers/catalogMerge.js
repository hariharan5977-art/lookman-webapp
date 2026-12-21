const productKey = (p) => {
  const code = String(p?.model || p?.productCode || '').trim();
  return code && `${p.brand || 'Color On'}|${code}`.toLowerCase();
};

export const sameProduct = (a, b) => Boolean(productKey(a)) && productKey(a) === productKey(b);

const idOf = (p) => String(p.id || '').toLowerCase().trim();

// The built-in catalog is a fallback copy: it (and any cached copy of it) gives way to the database's record.
export function mergeCatalog(cached, backend, builtIns) {
  const builtInIds = new Set(builtIns.map(idOf));
  const combined = cached.filter(p => !(builtInIds.has(idOf(p)) && backend.some(b => sameProduct(b, p))));
  const hasId = (p) => idOf(p) !== '' && combined.some(e => idOf(e) === idOf(p));
  backend.forEach(p => { if (!hasId(p)) combined.push(p); });
  builtIns.forEach(p => { if (!hasId(p) && !combined.some(e => sameProduct(e, p))) combined.push(p); });
  return combined;
}
