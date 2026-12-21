const productKey = (p) => {
  const code = String(p?.model || p?.productCode || '').trim();
  return code && `${p.brand || 'Color On'}|${code}`.toLowerCase();
};

export const sameProduct = (a, b) => Boolean(productKey(a)) && productKey(a) === productKey(b);

const idOf = (p) => String(p.id || '').toLowerCase().trim();
const isEmpty = (value) => !value || Object.keys(value).length === 0;

// Database records hold no key features, so the built-in copy still supplies them
const withBuiltInExtras = (record, builtIn) => {
  const extras = ['keyFeatures', 'functions']
    .filter(key => isEmpty(record[key]) && !isEmpty(builtIn?.[key]))
    .map(key => [key, builtIn[key]]);
  return extras.length ? { ...record, ...Object.fromEntries(extras) } : record;
};

// The built-in catalog is a fallback copy: it (and any cached copy of it) gives way to the database's record.
export function mergeCatalog(cached, backend, builtIns) {
  const builtInIds = new Set(builtIns.map(idOf));
  // the database's record beats any copy this browser cached of it
  const combined = cached.filter(p => !backend.some(b => idOf(b) === idOf(p) || (builtInIds.has(idOf(p)) && sameProduct(b, p))));
  const hasId = (p) => idOf(p) !== '' && combined.some(e => idOf(e) === idOf(p));
  backend.forEach(p => { if (!hasId(p)) combined.push(p); });
  builtIns.forEach(p => { if (!hasId(p) && !combined.some(e => sameProduct(e, p))) combined.push(p); });
  return combined.map(p => withBuiltInExtras(p, builtIns.find(b => sameProduct(b, p))));
}
