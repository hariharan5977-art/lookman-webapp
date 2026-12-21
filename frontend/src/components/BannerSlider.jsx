import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { API_BASE } from '../controllers/api';

export const bannerImage = (id) => `${API_BASE}/banners/${id}/image`;

// The banners added in the admin panel, sliding on the home page. Nothing shows when there are none.
export default function BannerSlider() {
  const [banners, setBanners] = useState([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef(null);

  useEffect(() => {
    fetch(`${API_BASE}/banners`)
      .then(res => res.json())
      .then(data => { if (Array.isArray(data.banners)) setBanners(data.banners); })
      .catch(err => console.warn('Could not load banners:', err.message));
  }, []);

  const count = banners.length;
  const go = (step) => setIndex(i => (i + step + count) % count);

  useEffect(() => {
    if (count < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Restarts after every change, so a picture picked by hand stays its full time
    const timer = setTimeout(() => go(1), 4000);
    return () => clearTimeout(timer);
  }, [index, count, paused]);

  if (!count) return null;

  const arrow = 'absolute top-1/2 -translate-y-1/2 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/85 hover:bg-white text-slate-800 shadow flex items-center justify-center cursor-pointer';

  return (
    <section aria-label="Banners" aria-roledescription="carousel" className="w-full max-w-[2000px] mx-auto wide-2000-symmetric pt-6 sm:pt-10">
      <div
        className="relative overflow-hidden rounded-2xl bg-slate-100 aspect-[8/3]"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
        onTouchStart={e => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={e => {
          const moved = e.changedTouches[0].clientX - touchX.current;
          if (count > 1 && Math.abs(moved) > 40) go(moved < 0 ? 1 : -1);
        }}
      >
        <div className="flex h-full transition-transform duration-700 ease-in-out motion-reduce:transition-none" style={{ transform: `translateX(-${index * 100}%)` }}>
          {banners.map((banner, i) => (
            <img
              key={banner.id}
              src={bannerImage(banner.id)}
              alt={banner.title || `Banner ${i + 1}`}
              aria-hidden={i !== index}
              className="w-full h-full shrink-0 object-contain"
            />
          ))}
        </div>

        {count > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous banner" className={`${arrow} left-2 sm:left-4`}><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => go(1)} aria-label="Next banner" className={`${arrow} right-2 sm:right-4`}><ChevronRight size={18} /></button>
            <div className="absolute bottom-2 sm:bottom-3 inset-x-0 flex justify-center gap-2">
              {banners.map((banner, i) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Show banner ${i + 1}`}
                  aria-current={i === index}
                  className={`h-2 rounded-full shadow cursor-pointer transition-all ${i === index ? 'w-6 bg-[#ea0004]' : 'w-2 bg-white'}`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
