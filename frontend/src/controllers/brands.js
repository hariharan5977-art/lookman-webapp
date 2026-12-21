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

export const brandOf = (product) => product?.brand || DEFAULT_BRAND.name;

// Color On first, then every brand added from the admin panel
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

  return [DEFAULT_BRAND, ...added];
}
