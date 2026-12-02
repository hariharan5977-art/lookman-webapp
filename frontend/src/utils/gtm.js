export const GTM_ID = 'GTM-KQRVMS5W';

const VIEW_TITLES = {
  home: 'Lookman Distribution | CCTV & Security Surveillance Solutions',
  about: 'About Us | Lookman Distribution',
  catalog: 'Products | Lookman Distribution',
  solutions: 'Solutions | Lookman Distribution',
  brands: 'Brands | Lookman Distribution',
  contact: 'Contact Us | Lookman Distribution',
  calculator: 'Solution Calculator | Lookman Distribution',
  checkout: 'Secure Checkout | Lookman Distribution',
  orders: 'Track Order | Lookman Distribution',
  admin: 'Admin Portal | Lookman Distribution',
};

let lastTrackedUrl = '';

/**
 * Updates document title and pushes a structured SPA page view event
 * to Google Tag Manager's dataLayer (GTM-KQRVMS5W).
 */
export function trackPageView({ viewMode = 'home', category, model, solutionId } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  let pageTitle = VIEW_TITLES[viewMode] || VIEW_TITLES.home;
  if (viewMode === 'catalog' && model) {
    pageTitle = `${model} | Products | Lookman Distribution`;
  } else if (viewMode === 'catalog' && category && category !== 'all' && category !== 'All') {
    pageTitle = `${category} | Products | Lookman Distribution`;
  } else if (viewMode === 'solutions' && solutionId) {
    const formatted = String(solutionId)
      .split('-')
      .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
      .join(' ');
    pageTitle = `${formatted} Solution | Lookman Distribution`;
  }

  document.title = pageTitle;

  const hashPart = window.location.hash || `#${viewMode === 'catalog' ? 'products' : viewMode}`;
  const pagePath = `/${hashPart.replace(/^#\/?/, '')}`;
  const pageLocation = window.location.href;

  if (lastTrackedUrl === `${pageLocation}|${pageTitle}`) return;
  lastTrackedUrl = `${pageLocation}|${pageTitle}`;

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event: 'virtual_page_view',
    gtm_container_id: GTM_ID,
    page_path: pagePath,
    page_location: pageLocation,
    page_title: pageTitle,
    page_view_mode: viewMode,
  });
}
