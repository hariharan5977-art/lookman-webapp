import React, { useEffect, useState } from 'react';
import { ImagePlus, RotateCcw } from 'lucide-react';
import { API_BASE, adminFetch, bannerImage } from '../controllers/api';
import { PAGE_BANNERS } from '../controllers/pageBanners';
import { toBannerJpeg } from '../controllers/imageFile';

// The banner at the top of each page other than home: one picture per page, replaced by uploading another
export default function PageBannerManager() {
  const [current, setCurrent] = useState({}); // page -> the banner the admin set, or null
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => Promise.all(PAGE_BANNERS.map(({ page }) => (
    fetch(`${API_BASE}/banners?page=${page}`)
      .then(res => res.json())
      .then(data => [page, data.banners.find(b => b.page === page) || null]) // an older server sends the home pictures
  )))
    .then(rows => setCurrent(Object.fromEntries(rows)))
    .catch(() => setError('Could not load the page banners. Check that the server is running and up to date.'));

  useEffect(() => { load(); }, []);

  // Runs one change on the server, then shows what is really stored. Gives back the server's answer, or null on failure.
  const send = async (page, path, options) => {
    setBusy(page);
    setError('');
    let data = null;
    try {
      const res = await adminFetch(path, options);
      data = await res.json();
      if (!data.success) throw new Error(data.message);
      await load();
    } catch (err) {
      setError(err.message || 'The server could not be reached.');
      data = null;
    }
    setBusy('');
    return data;
  };

  const replace = async (page, e) => {
    const file = e.target.files[0];
    e.target.value = ''; // picking the same file again must still work
    if (!file) return;
    setError('');
    let image;
    try {
      image = await toBannerJpeg(file);
    } catch {
      return setError('That file is not a picture this browser can read.');
    }
    const data = await send(page, '/banners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page, image })
    });
    // A server that predates page banners files the picture under the home page: take it back out
    if (data && data.banner.page !== page) {
      await send(page, `/banners/${data.banner.id}`, { method: 'DELETE' });
      setError('The server is out of date and cannot keep page banners yet. Update the server, then try again.');
    }
  };

  const useDefault = (page, banner) => {
    if (window.confirm('Go back to the original banner on this page?')) send(page, `/banners/${banner.id}`, { method: 'DELETE' });
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-heading font-bold text-slate-900">Page banners</h2>
        <p className="text-xs text-slate-500">The wide picture at the top of each page. A new picture replaces the one shown now. Use a wide picture (about 2000 × 465); it fills the width and is trimmed at the top and bottom to fit.</p>
      </div>

      {error && <p role="alert" className="text-xs font-bold text-red-600">{error}</p>}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PAGE_BANNERS.map(({ page, label, fallback }) => {
          const banner = current[page];
          return (
            <li key={page} className="bg-white rounded-2xl border border-gray-200 p-3 space-y-2">
              <img
                src={banner ? bannerImage(banner.id) : fallback}
                alt={`Banner of the ${label}`}
                className="w-full aspect-[2000/465] object-cover bg-slate-100 rounded-xl"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">{label} <span className="font-normal text-slate-500">({banner ? 'your picture' : 'original'})</span></span>
                {banner && (
                  <button type="button" onClick={() => useDefault(page, banner)} disabled={Boolean(busy)} className="shrink-0 flex items-center gap-1 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg px-2 py-1 cursor-pointer">
                    <RotateCcw size={14} /> Use original
                  </button>
                )}
              </div>
              <label className="flex items-center justify-center gap-2 border-2 border-dashed border-gray-300 rounded-xl p-2.5 cursor-pointer hover:border-[#ea0004] text-xs font-bold text-slate-600 focus-within:border-[#ea0004]">
                <ImagePlus size={15} />
                <span>{busy === page ? 'Please wait…' : 'Choose a new banner'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={e => replace(page, e)} className="sr-only" />
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
