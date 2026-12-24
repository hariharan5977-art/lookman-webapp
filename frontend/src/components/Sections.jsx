import React from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react';
import { saveLayout, useSiteContent } from '../controllers/siteContent';
import { orderIds } from '../controllers/sectionOrder';

const BAR_BUTTON = 'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer disabled:opacity-30 disabled:cursor-default hover:bg-white/15';

// Marks one section of a page. <Sections> reads its id and label and shows its children.
export const Section = () => null;

// The sections of a page, in the order the admin chose and without the ones the admin hid. While the
// admin is editing, every section shows a bar to move it, hide it or show it again.
export default function Sections({ page, children }) {
  const { layout, editMode } = useSiteContent();
  const items = React.Children.toArray(children).filter(React.isValidElement);
  const byId = new Map(items.map(item => [item.props.id, item]));
  const ids = orderIds(items.map(item => item.props.id), layout.orders[page] || []);

  const change = async (next) => {
    try {
      await saveLayout(next);
    } catch (err) {
      window.alert(err.message || 'The server could not be reached.');
    }
  };
  const move = (id, step) => {
    const next = [...ids];
    const at = next.indexOf(id);
    [next[at], next[at + step]] = [next[at + step], next[at]];
    change({ ...layout, orders: { ...layout.orders, [page]: next } });
  };
  const toggle = (key) => change({
    ...layout,
    hidden: layout.hidden.includes(key) ? layout.hidden.filter(k => k !== key) : [...layout.hidden, key]
  });

  return ids.map((id, at) => {
    const { label, children: content } = byId.get(id).props;
    const key = `${page}:${id}`;
    const hidden = layout.hidden.includes(key);
    if (hidden && !editMode) return null;
    // `contents` makes the wrapper vanish from the layout, so a visitor sees exactly the section itself
    return (
      <div key={id} data-section={key} className={editMode ? 'relative' : 'contents'}>
        {editMode && (
          <div data-site-editor className="absolute top-2 left-2 z-[9996] flex items-center gap-1 bg-slate-900 text-white rounded-lg px-2 py-1 shadow-lg">
            <span className="text-[11px] font-bold px-1">{label}{hidden ? ' (hidden from visitors)' : ''}</span>
            <button type="button" className={BAR_BUTTON} disabled={at === 0} onClick={() => move(id, -1)} aria-label={`Move ${label} up`}><ArrowUp size={13} /> Up</button>
            <button type="button" className={BAR_BUTTON} disabled={at === ids.length - 1} onClick={() => move(id, 1)} aria-label={`Move ${label} down`}><ArrowDown size={13} /> Down</button>
            <button type="button" className={BAR_BUTTON} onClick={() => toggle(key)} aria-label={`${hidden ? 'Show' : 'Hide'} ${label}`}>
              {hidden ? <Eye size={13} /> : <EyeOff size={13} />} {hidden ? 'Show' : 'Hide'}
            </button>
          </div>
        )}
        {hidden ? <div className="opacity-30">{content}</div> : content}
      </div>
    );
  });
}
