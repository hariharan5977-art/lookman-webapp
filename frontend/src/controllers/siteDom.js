// Puts the admin's changes on the page. Wherever the site shows a text, a hint, a hover text or a
// picture the admin changed, this swaps in the new one. It works on the page itself, so everything
// on every page can be changed, including what comes from the database. Texts and pictures match by
// their exact wording or address, so one that appears in two places is changed in both.

const SKIP = 'script, style, textarea, [data-site-editor]';
// Attributes that hold wording; `src` holds a picture's address
const TEXT_ATTRS = ['placeholder', 'title', 'alt', 'aria-label'];
const ATTRS = [...TEXT_ATTRS, 'src'];
const ATTR_SELECTOR = [...TEXT_ATTRS.map(attr => `[${attr}]`), 'img[src]'].join(',');
export const NO_CONTENT = { texts: new Map(), images: new Map() };

const textOriginals = new WeakMap(); // text node -> the text the site put there
const textApplied = new WeakMap();   // text node -> the text swapped in
const attrRecords = new WeakMap();   // element -> Map(attribute -> { original, applied })

// The wording a change is stored under: the text without the spaces around it
export const textKey = (text) => text.trim();

// What the site itself put in a text node, before any change was swapped in
export const originalText = (node) => (textApplied.get(node) === node.nodeValue ? textOriginals.get(node) : node.nodeValue);

// What the site itself put in an attribute, before any change was swapped in
export function originalAttr(el, attr) {
  const record = attrRecords.get(el)?.get(attr);
  const current = el.getAttribute(attr);
  return record && record.applied === current ? record.original : current;
}

function rewriteText(node, texts) {
  if (node.parentElement?.closest(SKIP)) return;
  // The site may have written new text into a node we had changed; then that is the original now
  const original = originalText(node);
  const key = textKey(original);
  const to = key ? texts.get(key) : undefined;
  let wanted = original;
  if (to !== undefined) {
    const lead = original.slice(0, original.indexOf(key));
    wanted = lead + to + original.slice(lead.length + key.length);
  }
  if (wanted === node.nodeValue) return;
  textOriginals.set(node, original);
  textApplied.set(node, wanted);
  node.nodeValue = wanted;
}

function rewriteAttr(el, attr, { texts, images }) {
  const current = el.getAttribute(attr);
  if (current === null || (attr === 'src' && el.tagName !== 'IMG') || el.closest(SKIP)) return;
  const original = originalAttr(el, attr);
  const to = attr === 'src' ? images.get(original) : texts.get(textKey(original));
  const wanted = to ?? original;
  if (wanted === current) return;
  const records = attrRecords.get(el) || new Map();
  records.set(attr, { original, applied: wanted });
  attrRecords.set(el, records);
  el.setAttribute(attr, wanted);
}

// Swaps the changes into everything under root (a text node or an element); NO_CONTENT puts the originals back
export function applyContent(content, root = document.body) {
  if (root.nodeType === Node.TEXT_NODE) return rewriteText(root, content.texts);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) rewriteText(node, content.texts);
  for (const el of [root, ...root.querySelectorAll(ATTR_SELECTOR)]) {
    for (const attr of ATTRS) rewriteAttr(el, attr, content);
  }
}

// Keeps up with the page: new elements, and text or attributes the site changes, get the changes too.
// Returns the function that stops watching.
export function watchContent(content) {
  if (!content.texts.size && !content.images.size) return () => {};
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') rewriteText(record.target, content.texts);
      else if (record.type === 'attributes') rewriteAttr(record.target, record.attributeName, content);
      else record.addedNodes.forEach(node => applyContent(content, node));
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  return () => observer.disconnect();
}

// The text node at a screen position, only when the position is on the text itself
function textAt(x, y) {
  const node = document.caretPositionFromPoint?.(x, y)?.offsetNode || document.caretRangeFromPoint?.(x, y)?.startContainer;
  if (node?.nodeType !== Node.TEXT_NODE || !textKey(node.nodeValue) || node.parentElement?.closest(SKIP)) return null;
  const range = document.createRange();
  range.selectNodeContents(node);
  const onText = [...range.getClientRects()].some(r => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
  return onText ? { node, rect: range.getBoundingClientRect() } : null;
}

const LABELS = { placeholder: 'Hint inside the field', title: 'Hover text', alt: 'Picture description' };

const attrFields = (el, attrs) => attrs
  .filter(attr => el.hasAttribute(attr))
  .map(attr => ({ label: LABELS[attr], original: textKey(originalAttr(el, attr)) }))
  .filter(field => field.original);

// What the admin can edit at a screen position: { rect, fields, image }, or null.
// `fields` are wordings (text, hover text, hint, picture description); `image` is a picture's address and what it shows now.
export function targetAt(x, y) {
  const text = textAt(x, y);
  if (text) {
    const fields = [{ label: 'Text', original: textKey(originalText(text.node)), multiline: true }];
    const titled = text.node.parentElement.closest('[title]');
    if (titled) fields.push(...attrFields(titled, ['title']));
    return { rect: text.rect, fields, image: null };
  }
  // A picture may sit under a see-through layer, so look through everything at that position
  const stack = document.elementsFromPoint(x, y).filter(el => !el.closest(SKIP));
  const img = stack.find(el => el.tagName === 'IMG');
  if (img) {
    return { rect: img.getBoundingClientRect(), fields: attrFields(img, ['alt']), image: { src: originalAttr(img, 'src'), shown: img.currentSrc || img.src } };
  }
  const el = stack[0]?.closest('[placeholder],[title]');
  const fields = el ? attrFields(el, ['placeholder', 'title']) : [];
  return fields.length ? { rect: el.getBoundingClientRect(), fields, image: null } : null;
}
