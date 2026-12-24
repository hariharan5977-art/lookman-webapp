import React, { useState } from 'react';
import { Pencil, RotateCcw } from 'lucide-react';
import { imageUrl, resetImage, resetText, saveLayout, useSiteContent } from '../controllers/siteContent';

// Where the website is edited, and the list of what has been changed. The changes themselves are made on
// the website: press "Edit this page" while logged in, then click a text or a picture.
export default function SiteTextManager({ onOpenSite }) {
  const { texts, images, layout } = useSiteContent();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Home slides are managed under Banners, so only the page sections are counted and reset here
  const sectionHidden = layout.hidden.filter(key => !key.startsWith('slide:'));
  const sectionsChanged = sectionHidden.length > 0 || Object.keys(layout.orders).length > 0;

  const run = async (question, change) => {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      await change();
    } catch (err) {
      setError(err.message || 'The server could not be reached.');
    }
    setBusy(false);
  };

  const resetButton = (onClick) => (
    <button type="button" onClick={onClick} disabled={busy} className="shrink-0 flex items-center gap-1 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg px-3 py-2 cursor-pointer disabled:opacity-50">
      <RotateCcw size={14} /> Reset to original
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-xs space-y-3">
        <h2 className="text-lg font-heading font-bold text-slate-900">Website content</h2>
        <p className="text-xs text-slate-500">
          Open the website while you are logged in and press <b>Edit this page</b> at the bottom left. Then click any text to change it (wherever the site shows exactly that wording, it shows your new text), click a logo or picture to replace it, and use the bar above each section on the Home and About Us pages to move or hide it. Hover text and form hints appear in the same box when you click the text or field.
        </p>
        <p className="text-xs text-slate-500">
          Not covered here: the sliding home pictures (Banners tab), the banner at the top of each page (Banners tab), and product names, details and pictures (Product Catalog). Words that are part of a picture only change when you upload a new picture.
        </p>
        <button type="button" onClick={onOpenSite} className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer" style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}>
          <Pencil size={14} /> Open the website to edit
        </button>
      </div>

      {error && <p role="alert" className="text-xs font-bold text-red-600">{error}</p>}

      <section aria-label="Edited texts" className="space-y-3">
        <h3 className="text-sm font-heading font-bold text-slate-900">Edited texts</h3>
        {texts.size === 0 ? (
          <p className="text-xs text-slate-500">No texts have been changed yet. The website shows its original wording.</p>
        ) : (
          <ul className="space-y-3">
            {[...texts].map(([from, to]) => (
              <li key={from} className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  <p className="text-slate-500 break-words">Original: {from}</p>
                  <p className="font-bold text-slate-900 break-words">Now: {to}</p>
                </div>
                {resetButton(() => run('Put the original text back on the website?', () => resetText(from)))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Replaced pictures" className="space-y-3">
        <h3 className="text-sm font-heading font-bold text-slate-900">Replaced pictures</h3>
        {images.size === 0 ? (
          <p className="text-xs text-slate-500">No pictures have been replaced yet.</p>
        ) : (
          <ul className="space-y-3">
            {[...images].map(([from, id]) => (
              <li key={from} className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                <img src={imageUrl(id)} alt="Your picture" className="w-24 h-16 object-contain bg-slate-100 rounded-lg shrink-0" />
                <p className="flex-1 min-w-0 text-xs text-slate-500 break-all">Replaces {from}</p>
                {resetButton(() => run('Put the original picture back on the website?', () => resetImage(from)))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Page sections" className="space-y-3">
        <h3 className="text-sm font-heading font-bold text-slate-900">Page sections</h3>
        {sectionsChanged ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <p className="flex-1 text-xs text-slate-500">
              {sectionHidden.length} hidden, and a different order on {Object.keys(layout.orders).length} page(s).
            </p>
            {resetButton(() => run('Show every section again, in its original order?', () => saveLayout({ hidden: layout.hidden.filter(key => key.startsWith('slide:')), orders: {} })))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">All sections are shown in their original order.</p>
        )}
      </section>
    </div>
  );
}
