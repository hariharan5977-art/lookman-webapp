import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Check, ImagePlus, Pencil } from 'lucide-react';
import { applyContent, NO_CONTENT, targetAt, watchContent } from '../controllers/siteDom';
import { imageUrl, loadSiteContent, resetImage, resetText, saveImage, saveText, setEditMode, useSiteContent } from '../controllers/siteContent';
import { toAssetImage } from '../controllers/imageFile';

const BUTTON = 'px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50';

// What is edited when one thing on the page is clicked: its wordings, and its picture if it is one
function EditDialog({ target, onClose }) {
  const { texts, images } = useSiteContent();
  const { fields, image } = target;
  const current = (field) => texts.get(field.original) ?? field.original;
  const [drafts, setDrafts] = useState(() => fields.map(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A picture kept inside the page itself (a product photo, say) has no address to recognise it by
  const replaceable = image && !/^(data|blob):/i.test(image.src) && image.src.length <= 500;

  const run = async (work) => {
    setBusy(true);
    setError('');
    try {
      await work();
      onClose();
    } catch (err) {
      setError(err.message || 'The server could not be reached.');
    }
    setBusy(false);
  };

  const save = () => run(async () => {
    for (const [i, field] of fields.entries()) {
      const to = drafts[i].replace(/\s*\n\s*/g, ' ').trim();
      if (to === current(field)) continue;
      if (!to) throw new Error(`${field.label} cannot be empty.`);
      await saveText(field.original, to);
    }
  });

  const pick = (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // picking the same file again must still work
    if (!file) return;
    run(async () => {
      let picture;
      try {
        picture = await toAssetImage(file);
      } catch {
        throw new Error('That file is not a picture this browser can read.');
      }
      await saveImage(image.src, picture);
    });
  };

  return (
    <div className="fixed inset-0 z-[10000] bg-black/50 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => e.key === 'Escape' && !busy && onClose()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-2xl p-5 shadow-2xl space-y-4 text-left"
      >
        <h2 className="text-base font-bold text-slate-900">{image ? 'Edit picture' : 'Edit'}</h2>

        {image && (
          <div className="space-y-2">
            <img src={image.shown} alt="" className="max-h-40 w-auto max-w-full object-contain bg-slate-100 rounded-lg border border-gray-200" />
            {replaceable ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${BUTTON} flex items-center gap-2 text-white focus-within:ring-2`} style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}>
                  <ImagePlus size={14} />
                  {busy ? 'Please wait…' : 'Choose a new picture'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={pick} className="sr-only" />
                </label>
                {images.has(image.src) && (
                  <button type="button" onClick={() => run(() => resetImage(image.src))} disabled={busy} className={`${BUTTON} border border-gray-300 text-slate-700`}>
                    Use original picture
                  </button>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">This picture comes from the product database. Change it under Product Catalog in the admin.</p>
            )}
          </div>
        )}

        {fields.map((field, i) => (
          <div key={field.label} className="space-y-1">
            <label className="block text-xs font-bold text-slate-700" htmlFor={`edit-field-${i}`}>{field.label}</label>
            <p className="text-[11px] text-slate-500">Original: <span className="text-slate-700">{field.original}</span></p>
            <textarea
              id={`edit-field-${i}`}
              autoFocus={i === 0 && !image}
              rows={field.multiline ? 4 : 2}
              maxLength={2000}
              value={drafts[i]}
              onChange={e => setDrafts(drafts.map((d, at) => (at === i ? e.target.value : d)))}
              className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm text-slate-900"
            />
            {texts.has(field.original) && (
              <button type="button" onClick={() => run(() => resetText(field.original))} disabled={busy} className="text-[11px] font-bold text-slate-600 underline cursor-pointer">
                Reset to original
              </button>
            )}
          </div>
        ))}

        {fields.length > 0 && <p className="text-[11px] text-slate-500">Everywhere the site shows exactly this wording, it will show the new text.</p>}
        {error && <p role="alert" className="text-xs font-bold text-red-600">{error}</p>}

        <div className="flex flex-wrap items-center gap-2">
          {fields.length > 0 && (
            <button type="button" onClick={save} disabled={busy} className={`${BUTTON} text-white`} style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}>
              {busy ? 'Please wait…' : 'Save'}
            </button>
          )}
          <button type="button" onClick={onClose} disabled={busy} className={`${BUTTON} text-slate-600`}>
            {fields.length > 0 ? 'Cancel' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}

// Shows what the admin changed on every page and, for a logged-in admin, lets any text, hint or picture
// on the page be changed by clicking it. `enabled` is off on the admin screens, which are never changed.
export default function SiteEditor({ admin, enabled }) {
  const { texts, images, editMode } = useSiteContent();
  const [hover, setHover] = useState(null); // what is under the pointer
  const [open, setOpen] = useState(null); // what is being edited
  const active = admin && enabled && editMode;

  useEffect(() => { loadSiteContent(); }, []);

  const content = useMemo(
    () => ({ texts, images: new Map([...images].map(([from, id]) => [from, imageUrl(id)])) }),
    [texts, images]
  );

  useLayoutEffect(() => {
    if (!enabled) return;
    applyContent(content);
    return watchContent(content);
  }, [enabled, content]);

  // Leaving the public pages puts the original wording back
  useLayoutEffect(() => {
    if (!enabled) return;
    return () => applyContent(NO_CONTENT);
  }, [enabled]);

  useEffect(() => {
    if (!admin || !enabled) { setEditMode(false); setOpen(null); }
  }, [admin, enabled]);

  useEffect(() => {
    if (!active) { setHover(null); return; }
    let frame = 0;
    const onEditor = (e) => e.target.closest?.('[data-site-editor]');
    const onMove = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setHover(open || onEditor(e) ? null : targetAt(e.clientX, e.clientY)?.rect || null));
    };
    // While editing, a click on something editable edits it instead of following the link or pressing the button
    const onClick = (e) => {
      if (open || onEditor(e)) return;
      const hit = targetAt(e.clientX, e.clientY);
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(hit);
    };
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('click', onClick, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('click', onClick, true);
    };
  }, [active, open]);

  if (!admin || !enabled) return null;

  return (
    <div data-site-editor>
      <button
        type="button"
        onClick={() => setEditMode(!editMode)}
        className="fixed bottom-5 left-5 z-[9998] flex items-center gap-2 px-4 py-2.5 rounded-full text-white text-xs font-bold shadow-lg cursor-pointer"
        style={{ background: editMode ? '#0f172a' : 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
      >
        {editMode ? <Check size={15} /> : <Pencil size={15} />}
        {editMode ? 'Done editing' : 'Edit this page'}
      </button>

      {active && (
        <p className="fixed left-5 bottom-[4.5rem] z-[9998] max-w-[17rem] bg-slate-900 text-white text-[11px] leading-snug rounded-xl px-3 py-2 shadow-lg">
          Click any text, picture or hint to change it. Use the bar on a section to move or hide it. Links and buttons will not open while you edit.
        </p>
      )}

      {hover && !open && (
        <div
          className="fixed z-[9997] pointer-events-none border-2 border-dashed border-[#ea0004] bg-[#ea0004]/10 rounded"
          style={{ left: hover.left - 3, top: hover.top - 3, width: hover.width + 6, height: hover.height + 6 }}
        />
      )}

      {open && <EditDialog target={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
