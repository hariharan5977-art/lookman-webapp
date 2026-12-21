import React, { useState } from 'react';
import { adminFetch } from '../controllers/api';
import { DEFAULT_BRAND } from '../controllers/brands';
import { CategoryEditor, toRows, fromRows } from './BrandCategories';

const EMPTY = { name: '', description: '', logo: '', rows: [] };
const toDraft = (brand) => ({ id: brand.id, name: brand.name, description: brand.description, logo: brand.logo || '', rows: toRows(brand.categories) });
const INPUT = 'w-full bg-slate-50 border border-gray-200 focus:border-[#ea0004] text-[#12182b] p-2.5 rounded-xl outline-none';

// Brand dropdown with an inline form to add or edit a brand. Not a <form>: it also sits inside the edit-product form.
export default function BrandPicker({ brands, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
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

  const editing = Boolean(draft?.id);

  const save = async () => {
    const { rows, id, name, ...fields } = draft;
    const body = { ...fields, categories: fromRows(rows) };
    const result = id
      ? await send(`/brands/${encodeURIComponent(id)}`, 'PUT', body)
      : await send('/brands', 'POST', { name, ...body });
    if (!result) return;
    onChange(result.brand.name);
    setDraft(null);
  };

  return (
    <div className="bg-white p-4 rounded-2xl border border-gray-200 text-xs space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="font-bold text-slate-700" htmlFor="brand-picker">Brand *</label>
        <select
          id="brand-picker"
          value={value}
          onChange={(e) => { setDraft(null); onChange(e.target.value); }}
          className="bg-slate-50 border border-gray-200 focus:border-[#ea0004] text-[#12182b] py-2 px-3 rounded-xl outline-none cursor-pointer min-w-48"
        >
          {brands.map(b => <option key={b.id} value={b.name}>{b.name}</option>)}
          {!brands.some(b => b.name === value) && <option value={value}>{value}</option>}
        </select>
        <button
          type="button"
          onClick={() => { setDraft(draft && !editing ? null : EMPTY); setError(''); }}
          className="font-bold text-[#ea0004] hover:underline cursor-pointer"
        >
          {draft && !editing ? 'Cancel new brand' : '+ Add new brand'}
        </button>
        {selected && (
          <button
            type="button"
            onClick={() => { setDraft(editing ? null : toDraft(selected)); setError(''); }}
            className="font-bold text-[#101f46] hover:underline cursor-pointer"
          >
            {editing ? 'Cancel editing' : `Edit ${selected.name}: description, logo, categories (${selected.categories?.length || 0})`}
          </button>
        )}
      </div>

      {draft && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          {!editing && (
            <label className="block font-bold text-slate-700">
              Brand Name *
              <input type="text" maxLength={40} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={`${INPUT} mt-1 font-normal`} />
            </label>
          )}
          <label className="block font-bold text-slate-700">
            Description *
            <textarea rows={4} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} className={`${INPUT} mt-1 font-normal`} />
          </label>
          <label className="block font-bold text-slate-700">
            Logo (optional)
            <input type="file" accept="image/*" onChange={(e) => pickLogo(e.target.files[0])} className="block mt-1 font-normal" />
          </label>
          {draft.logo && (
            <div className="flex items-center gap-3">
              <img src={draft.logo} alt="Logo preview" className="h-10 w-auto object-contain" />
              <button type="button" onClick={() => setDraft({ ...draft, logo: '' })} className="font-bold text-[#ea0004] hover:underline cursor-pointer">Remove logo</button>
            </div>
          )}
          <CategoryEditor rows={draft.rows} onChange={(rows) => setDraft({ ...draft, rows })} />
          <button
            type="button"
            onClick={save}
            disabled={saving || !draft.name.trim() || !draft.description.trim()}
            className="px-4 py-2 rounded-xl text-white font-bold disabled:opacity-50 cursor-pointer"
            style={{ background: 'linear-gradient(90deg, #ea0004 0%, #6a0006 100%)' }}
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Brand'}
          </button>
        </div>
      )}

      {error && <p role="alert" className="font-bold text-[#ea0004]">{error}</p>}
    </div>
  );
}
