// The ids of a page's sections in the order the admin chose. A section the admin has not placed
// (for example one added to the page later) keeps its own place, after the ones that were placed.
export function orderIds(ids, order) {
  const rank = (id, i) => {
    const at = order.indexOf(id);
    return at < 0 ? order.length + i : at;
  };
  return ids.map((id, i) => ({ id, rank: rank(id, i) })).sort((a, b) => a.rank - b.rank).map(({ id }) => id);
}
