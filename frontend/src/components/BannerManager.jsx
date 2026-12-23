import React, { useEffect, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { API_BASE, adminFetch, bannerImage } from '../controllers/api';

// Shrinks any picture to a slider-sized JPEG, so large photos can be uploaded as they are
async function toBannerJpeg(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / bitmap.width, 1920 / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function BannerManager() {
  const [banners, setBanners] = useState([]);
  const [image, setImage] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => fetch(`${API_BASE}/banners`)
    .then(res => res.json())
    .then(data => setBanners(data.banners))
    .catch(() => setError('Could not load the slider pictures. Check that the server is running and up to date.'));

  useEffect(() => { load(); }, []);

  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // picking the same file again must still work
    if (!file) return;
    setError('');
    try {
      setImage(await toBannerJpeg(file));
    } catch {
      setError('That file is not a picture this browser can read.');
    }
  };

  // Runs one change on the server, then shows what is really stored
  const send = async (path, options, done) => {
    setBusy(true);
    setError('');
    try {
      const res = await adminFetch(path, options);
      const data = await res.json();
      if (!data.success) throw new Error(data.message);
      done?.();
      await load();
    } catch (err) {
      setError(err.message || 'The server could not be reached.');
    }
    setBusy(false);
  };

  const add = (e) => {
    e.preventDefault();
    send('/banners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image, title })
    }, () => { setImage(''); setTitle(''); });
  };

  const remove = (banner) => {
    if (window.confirm('Delete this picture from the home page slider?')) send(`/banners/${banner.id}`, { method: 'DELETE' });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={add} className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-xs space-y-4">
        <div>
          <h2 className="text-lg font-heading font-bold text-slate-900">Home page slider</h2>
          <p className="text-xs text-slate-500">They join the sliding pictures at the top of the home page, after the built-in ones, in the order added. Use a wide picture the size of the built-in slides (2170 × 725). It fills the slide the same way: the menu bar sits over its top and it fades into the page at the bottom, so keep the important parts away from those edges.</p>
        </div>

        <label className="flex items-center justify-center gap-2 border-2 border-dashed border-gray-300 rounded-2xl p-4 cursor-pointer hover:border-[#ea0004] text-xs font-bold text-slate-600 focus-within:border-[#ea0004]">
          <ImagePlus size={16} />
          <span>{image ? 'Choose a different picture' : 'Choose a slider picture'}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} className="sr-only" />
        </label>

        {image && <img src={image} alt="Preview of the new slider picture" className="w-full max-w-2xl aspect-[2170/725] object-contain bg-slate-100 rounded-xl" />}

        <label className="block text-xs font-bold text-slate-700">
          Short description (optional, read aloud by screen readers)
          <input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} className="mt-1 w-full max-w-2xl block border border-gray-300 rounded-xl px-3 py-2 font-normal" />
        </label>

        {error && <p role="alert" className="text-xs font-bold text-red-600">{error}</p>}

        <button type="submit" disabled={!image || busy} className="px-5 py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-default" style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}>
          {busy ? 'Please wait…' : 'Add to slider'}
        </button>
      </form>

      {banners.length === 0 ? (
        <p className="text-xs text-slate-500">No pictures added yet. The home page slider shows only the built-in pictures.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {banners.map((banner, i) => (
            <li key={banner.id} className="bg-white rounded-2xl border border-gray-200 p-3 space-y-2">
              <img src={bannerImage(banner.id)} alt={banner.title || `Slider picture ${i + 1}`} className="w-full aspect-[2170/725] object-contain bg-slate-100 rounded-xl" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 truncate">{i + 1}. {banner.title || 'No description'}</span>
                <button type="button" onClick={() => remove(banner)} disabled={busy} className="shrink-0 flex items-center gap-1 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg px-2 py-1 cursor-pointer">
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
