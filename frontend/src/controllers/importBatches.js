// Netlify refuses a request over 6 MB, and each datasheet PDF travels inside it,
// so products are sent in groups that stay under that
export function importBatches(products, limit = 5_000_000) {
  const batches = [];
  let size = 0;
  for (const product of products) {
    const length = JSON.stringify(product).length;
    if (!batches.length || size + length > limit) {
      batches.push([]);
      size = 0;
    }
    batches[batches.length - 1].push(product);
    size += length;
  }
  return batches;
}
