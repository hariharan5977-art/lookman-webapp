import React, { useState } from 'react';
import { adminFetch } from '../controllers/api';
import { DEFAULT_BRAND } from '../controllers/brands';
import { CategoryEditor, toRows, fromRows } from './BrandCategories';

const EMPTY = { name: '', description: '', logo: '', rows: [] };
const INPUT = 'w-full bg-slate-50 border border-gray-200 focus:border-[#ea0004] text-[#12182b] p-2.5 rounded-xl outline-none';

// Brand dropdown with an inline "add new brand" form. Not a <form>: it also sits inside the edit-product form.
export default function BrandPicker({ brands, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editRows, setEditRows] = useState(null);
  const selected = brands.find(b => b.name === value && b.id !== DEFAULT_BRAND.id);

  const pickLogo = (file) => {
    if (!file) return;
    if (file.size > 700 * 1024) {
      setError('Logo must be an image under 700 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setDraft(prev => ({ ...prev, logo: reader.result }));
    reader.readAsDataURL(file);
  };

  const send = async (path, method, body) => {
    setSaving(true);
    setError('');
    try {
      const res = await adminFetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) {
        throw new Error(result.message || `The server could not save the brand (${res.status}).`);
      }
      window.dispatchEvent(new Event('lookman_brands_updated'));
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    const { rows, ...brand } = draft;
    const result = await send('/brands', 'POST', { ...brand, categories: fromRows(rows) });
    if (!result) return;
    onChange(result.brand.name);
    setDraft(null);
  };

  const saveCategories = async () => {
    if (await send(`/brands/${encodeURIComponent(selected.id)}/categories`, 'PUT', { categories: fromRows(editRows) })) setEditRows(null);
  };

  return (
    <div className="bg-white p-4 rounded-2xl border border-gray-200 text-xs space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="font-bold text-slate-700" htmlFor="brand-picker">Brand *</label>
        <select
          id="brand-picker"
          value={value}
          onChange={(e) => { setEditRows(null); onChange(e.target.value); }}
          className="bg-slate-50 border border-gray-200 focus:border-[#ea0004] text-[#12182b] py-2 px-3 rounded-xl outline-none cursor-pointer min-w-48"
        >
          {brands.map(b => <option key={b.id} value={b.name}>{b.name}</option>)}
          {!brands.some(b => b.name === value) && <option value={value}>{value}</option>}
        </select>
        <button
          type="button"
          onClick={() => { setDraft(draft ? null : EMPTY); setEditRows(null); setError(''); }}
          className="font-bold text-[#ea0004] hover:underline cursor-pointer"
        >
          {draft ? 'Cancel new brand' : '+ Add new brand'}
        </button>
        {selected && !draft && (
          <button
            type="button"
            onClick={() => { setEditRows(editRows ? null : toRows(selected.categories)); setError(''); }}
            className="font-bold text-[#101f46] hover:underline cursor-pointer"
          >
            {editRows ? 'Cancel categories' : `Categories of ${selected.name} (${selected.categories?.length || 0})`}
          </button>
        )}
      </div>

      {selected && editRows && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <CategoryEditor rows={editRows} onChange={setEditRows} />
          <button
            type="button"
            onClick={saveCategories}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-white font-bold disabled:opacity-50 cursor-pointer"
            style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
          >
            {saving ? 'Saving...' : 'Save Categories'}
          </button>
        </div>
      )}

      {draft && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <label className="block font-bold text-slate-700">
            Brand Name *
            <input type="text" maxLength={40} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${INPUT} mt-1 font-normal`} />
          </label>
          <label className="block font-bold text-slate-700">
            Description *
            <textarea rows={4} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`${INPUT} mt-1 font-normal`} />
          </label>
          <label className="block font-bold text-slate-700">
            Logo (optional)
            <input type="file" accept="image/*" onChange={(e) => pickLogo(e.target.files[0])} className="block mt-1 font-normal" />
          </label>
          {draft.logo && <img src={draft.logo} alt="Logo preview" className="h-10 w-auto object-contain" />}
          <CategoryEditor rows={draft.rows} onChange={(rows) => setDraft({ ...draft, rows })} />
          <button
            type="button"
            onClick={save}
            disabled={saving || !draft.name.trim() || !draft.description.trim()}
            className="px-4 py-2 rounded-xl text-white font-bold disabled:opacity-50 cursor-pointer"
            style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
          >
            {saving ? 'Saving...' : 'Save Brand'}
          </button>
        </div>
      )}

      {error && <p role="alert" className="font-bold text-[#ea0004]">{error}</p>}
    </div>
  );
}
