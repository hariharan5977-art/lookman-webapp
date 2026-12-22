import { useEffect, useState } from 'react';
import { API_BASE } from './api';

export const DEFAULT_BRAND = {
  id: 'color-on',
  name: 'Color On',
  headline: 'Color On Surveillance Systems',
  tagline: '24/7 Full Color High-Definition Surveillance & AI Hardware',
  subheading: 'Full Spectrum Color Optics, Even in Zero Light',
  description: 'Color On is an industry-leading security technology brand engineered to deliver vivid, full-spectrum color video capture 24/7. Equipped with advanced F1.0 super-large apertures, cutting-edge optical sensors, and warm auxiliary illumination, Color On cameras ensure pristine clarity even in zero-lux pitch darkness.',
  logo: '/color_on_logo.png'
};

// Drix is built in like Color On; its categories follow the menu of drix.co.in
export const DRIX_BRAND = {
  id: 'drix',
  name: 'Drix',
  description: 'Drix Home Intelligence: made-in-India smart touch switches and complete home automation. Control lights, fans, curtains and appliances by switch, app or voice.',
  logo: '/drix_logo.png',
  categories: [
    { name: 'Smart Switches', subcategories: ['D1 Series', 'D2 Series', 'D3 Series', 'D5 Series', 'Flex Switch'] },
    { name: 'Modules', subcategories: [] },
    { name: 'Sensors', subcategories: [] },
    { name: 'Gateway', subcategories: [] },
    { name: 'Door Locks', subcategories: [] },
    { name: 'Breaker', subcategories: [] }
  ]
};

const BUILT_IN = [DEFAULT_BRAND, DRIX_BRAND];

export const isBuiltInBrand = (brand) => BUILT_IN.some(b => b.id === brand.id);

export const brandOf = (product) => product?.brand || DEFAULT_BRAND.name;

export const sameName = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

// A brand's own category list; empty for Color On, whose taxonomy is built in
export const categoriesOf = (brands, name) => brands.find(b => b.name === name)?.categories || [];

// Where a product sits in that list: its own category, or the first one when it names none of them
export function placeInBrand(list, product) {
  const category = list.find(c => sameName(c.name, product.category)) || list[0];
  const wanted = product.subcategory !== undefined ? [product.subcategory] : product.categories || [];
  const subcategory = category.subcategories.find(s => wanted.some(w => sameName(w, s))) || '';
  return { category: category.name, subcategory };
}

// The built-in brands first, then every brand added from the admin panel
export function useBrands() {
  const [added, setAdded] = useState([]);

  useEffect(() => {
    const load = () => fetch(`${API_BASE}/brands`)
      .then(res => res.json())
      .then(data => { if (Array.isArray(data.brands)) setAdded(data.brands); })
      .catch(err => console.warn('Could not load brands:', err.message));
    load();
    window.addEventListener('lookman_brands_updated', load);
    return () => window.removeEventListener('lookman_brands_updated', load);
  }, []);

  return [...BUILT_IN, ...added.filter(b => !isBuiltInBrand(b))];
}
