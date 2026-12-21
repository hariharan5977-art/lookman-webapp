import React from 'react';

const INPUT = 'bg-slate-50 border border-gray-200 focus:border-[#ea0004] text-[#12182b] p-2 rounded-xl outline-none min-w-0';
// These inputs can sit inside the edit-product form, where Enter would save the product
const keepEnter = (e) => { if (e.key === 'Enter') e.preventDefault(); };

export const toRows = (categories = []) => categories.map(c => ({ name: c.name, subs: c.subcategories.join(', ') }));
export const fromRows = (rows) => rows
  .filter(r => r.name.trim() || r.subs.trim())
  .map(r => ({ name: r.name, subcategories: r.subs.split(',') }));

export function CategoryEditor({ rows, onChange }) {
  const set = (index, patch) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <fieldset className="space-y-2">
      <legend className="font-bold text-slate-700 mb-1">Categories (subcategories are optional, separated by commas)</legend>
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          <input aria-label={`Category ${i + 1}`} placeholder="Category" maxLength={60} value={row.name} onKeyDown={keepEnter} onChange={(e) => set(i, { name: e.target.value })} className={`${INPUT} w-48`} />
          <input aria-label={`Subcategories of category ${i + 1}`} placeholder="Subcategories, e.g. 2MP, 4MP" value={row.subs} onKeyDown={keepEnter} onChange={(e) => set(i, { subs: e.target.value })} className={`${INPUT} flex-1`} />
          <button type="button" onClick={() => onChange(rows.filter((_, n) => n !== i))} className="font-bold text-[#ea0004] hover:underline cursor-pointer">Remove</button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, { name: '', subs: '' }])} className="font-bold text-[#ea0004] hover:underline cursor-pointer">+ Add category</button>
    </fieldset>
  );
}

// Category and subcategory dropdowns for one product of a brand that has its own list
export function BrandCategorySelect({ list, value, onChange, auto }) {
  const subcategories = list.find(c => c.name === value.category)?.subcategories || [];
  return (
    <div className="flex flex-col gap-1.5">
      <select aria-label="Category" value={value.category} onChange={(e) => onChange({ category: e.target.value, subcategory: '' })} className={`${INPUT} w-full cursor-pointer`}>
        {auto && <option value="">{auto}</option>}
        {list.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
      </select>
      {subcategories.length > 0 && (
        <select aria-label="Subcategory" value={value.subcategory} onChange={(e) => onChange({ category: value.category, subcategory: e.target.value })} className={`${INPUT} w-full cursor-pointer`}>
          <option value="">No subcategory</option>
          {subcategories.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      )}
    </div>
  );
}
