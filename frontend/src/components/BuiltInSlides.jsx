import React, { useState } from 'react';
import { Eye, EyeOff, ImagePlus, RotateCcw } from 'lucide-react';
import { HERO_BGS, slideKey } from '../controllers/heroSlides';
import { imageUrl, resetImage, saveImage, saveLayout, useSiteContent } from '../controllers/siteContent';
import { toBannerJpeg } from '../controllers/imageFile';

// The sliding pictures that come with the home page: each can be replaced by another picture or hidden.
// Pictures added in the section above are separate and follow these in the slideshow.
export default function BuiltInSlides() {
  const { images, layout } = useSiteContent();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  // Runs one change; shows the server's reason when it fails
  const run = async (url, change) => {
    setBusy(url);
    setError('');
    try {
      await change();
    } catch (err) {
      setError(err.message || 'The server could not be reached.');
    }
    setBusy('');
  };

  const replace = (url, e) => {
    const file = e.target.files[0];
    e.target.value = ''; // picking the same file again must still work
    if (!file) return;
    run(url, async () => {
      let image;
      try {
        image = await toBannerJpeg(file);
      } catch {
        throw new Error('That file is not a picture this browser can read.');
      }
      await saveImage(url, image);
    });
  };

  const toggle = (url) => run(url, () => {
    const key = slideKey(url);
    const hidden = layout.hidden.includes(key) ? layout.hidden.filter(k => k !== key) : [...layout.hidden, key];
    return saveLayout({ ...layout, hidden });
  });

  const useOriginal = (url) => {
    if (window.confirm('Go back to the original picture in this slide?')) run(url, () => resetImage(url));
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-heading font-bold text-slate-900">Built-in home slides</h2>
        <p className="text-xs text-slate-500">The sliding pictures that come with the home page. Replace one with a new picture, or hide it from the slideshow. Pictures you add above follow these.</p>
      </div>

      {error && <p role="alert" className="text-xs font-bold text-red-600">{error}</p>}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {HERO_BGS.map(({ url, label }) => {
          const hidden = layout.hidden.includes(slideKey(url));
          const replaced = images.has(url);
          return (
            <li key={url} className="bg-white rounded-2xl border border-gray-200 p-3 space-y-2">
              <img
                src={replaced ? imageUrl(images.get(url)) : url}
                alt={`Home slide: ${label}`}
                className={`w-full aspect-[2145/733] object-cover bg-slate-100 rounded-xl ${hidden ? 'opacity-40' : ''}`}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  {label} <span className="font-normal text-slate-500">({hidden ? 'hidden' : replaced ? 'your picture' : 'original'})</span>
                </span>
                <div className="shrink-0 flex items-center gap-1">
                  {replaced && (
                    <button type="button" onClick={() => useOriginal(url)} disabled={Boolean(busy)} className="flex items-center gap-1 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg px-2 py-1 cursor-pointer disabled:opacity-50">
                      <RotateCcw size={14} /> Use original
                    </button>
                  )}
                  <button type="button" onClick={() => toggle(url)} disabled={Boolean(busy)} className="flex items-center gap-1 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg px-2 py-1 cursor-pointer disabled:opacity-50">
                    {hidden ? <Eye size={14} /> : <EyeOff size={14} />} {hidden ? 'Show' : 'Hide'}
                  </button>
                </div>
              </div>
              <label className="flex items-center justify-center gap-2 border-2 border-dashed border-gray-300 rounded-xl p-2.5 cursor-pointer hover:border-[#ea0004] text-xs font-bold text-slate-600 focus-within:border-[#ea0004]">
                <ImagePlus size={15} />
                <span>{busy === url ? 'Please wait…' : 'Replace picture'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={Boolean(busy)} onChange={e => replace(url, e)} className="sr-only" />
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
