// The sliding pictures built into the home page. The admin can replace or hide each one; the
// pictures added in Admin > Banners follow them.
export const HERO_BGS = [
  // its logos sit at the top edge, so it starts below the menu bar instead of behind it
  { url: '/hero_slide0_mastel.png', belowBar: true, label: 'MAS-TEL' },
  { url: '/hero_slide1_anpr.png', label: 'ANPR technology' },
  { url: '/hero_slide2_makeinindia.png', label: 'Make in India' },
  { url: '/hero_slide3_smartersecurity.png', label: 'Smarter security' },
  { url: '/hero_slide4_solar.png', label: 'Solar' }
];

// How the layout lists a slide the admin hid
export const slideKey = (url) => `slide:${url}`;
