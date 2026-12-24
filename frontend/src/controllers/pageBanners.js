// The banner at the top of each page other than home, with the picture it has until the admin sets one.
// `page` is the page's view name in App.jsx and its name on the server.
export const PAGE_BANNERS = [
  { page: 'catalog', label: 'Products page', fallback: '/products_showcase_hero_v3.png' },
  { page: 'solutions', label: 'Solutions page', fallback: '/solutions_consulting_hero_v3.webp' },
  { page: 'brands', label: 'Brands page', fallback: '/brands_hero_bg.png' },
  { page: 'contact', label: 'Contact page', fallback: '/contact_support_hero_v3.webp' },
  { page: 'about', label: 'About Us page', fallback: '/about_corporate_hero.webp' }
];
