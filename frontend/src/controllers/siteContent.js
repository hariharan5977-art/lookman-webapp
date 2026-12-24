import { useSyncExternalStore } from 'react';
import { API_BASE, adminFetch } from './api';

// What the admin has changed on the website: edited texts, replaced pictures, hidden and re-ordered
// sections. One shared copy, so the page, the editor and the admin screens always agree.

const CACHE = 'lookman_site_content';
export const imageUrl = (id) => `${API_BASE}/content/image/${id}`;

// The server's answer as the page uses it. `images` maps a picture's original address to the id of its replacement.
function fromServer(data) {
  return {
    texts: new Map((data.texts || []).map(({ from, to }) => [from, to])),
    images: new Map((data.images || []).map(({ from, id }) => [from, id])),
    layout: { hidden: data.layout?.hidden || [], orders: data.layout?.orders || {} }
  };
}

const toServer = ({ texts, images, layout }) => ({
  texts: [...texts].map(([from, to]) => ({ from, to })),
  images: [...images].map(([from, id]) => ({ from, id })),
  layout
});

// Repeat visitors get the last known changes at once, so the old wording never flashes on the page
function readCache() {
  try {
    return fromServer(JSON.parse(localStorage.getItem(CACHE) || '{}'));
  } catch {
    return fromServer({});
  }
}

let state = { ...readCache(), editMode: false };
const listeners = new Set();

function set(patch) {
  state = { ...state, ...patch };
  localStorage.setItem(CACHE, JSON.stringify(toServer(state)));
  listeners.forEach(listener => listener());
}

export const useSiteContent = () => useSyncExternalStore(
  (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
  () => state
);

export const setEditMode = (editMode) => {
  if (state.editMode !== editMode) set({ editMode });
};

export async function loadSiteContent() {
  try {
    const res = await fetch(`${API_BASE}/content`);
    const data = await res.json();
    if (data.success) set(fromServer(data));
  } catch {
    // the site still works with what it has
  }
}

// Runs one change on the server; throws with a message the admin can read
async function call(path, method, body) {
  const res = await adminFetch(`/content/${path}`, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('The server could not do that. It may need to be updated.');
  }
  if (!data.success) throw new Error(data.message);
  return data;
}

// Saving a text as itself is the same as resetting it
export async function saveText(from, to) {
  await call('text', 'PUT', { from, to });
  const texts = new Map(state.texts);
  if (to === from) texts.delete(from);
  else texts.set(from, to);
  set({ texts });
}

export async function resetText(from) {
  await call(`text?from=${encodeURIComponent(from)}`, 'DELETE');
  const texts = new Map(state.texts);
  texts.delete(from);
  set({ texts });
}

export async function saveImage(from, image) {
  const data = await call('image', 'PUT', { from, image });
  set({ images: new Map(state.images).set(from, data.image.id) });
}

export async function resetImage(from) {
  await call(`image?from=${encodeURIComponent(from)}`, 'DELETE');
  const images = new Map(state.images);
  images.delete(from);
  set({ images });
}

export async function saveLayout(layout) {
  await call('layout', 'PUT', layout);
  set({ layout });
}
