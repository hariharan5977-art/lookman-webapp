// Centralized API Base URL configuration connected to Render backend
export const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://lookman-nv4e.onrender.com';
export const API_BASE = import.meta.env.VITE_API_URL || `${BACKEND_URL.replace(/\/+$/, '')}/api`;

// The pictures added under Admin > Hero Slider
export const bannerImage = (id) => `${API_BASE}/banners/${id}/image`;

// Requests that need the admin login. A rejected token sends the admin back to the login screen.
export async function adminFetch(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${localStorage.getItem('lookman_token')}` }
  });
  if (res.status === 401 && localStorage.getItem('lookman_user')) {
    localStorage.removeItem('lookman_user');
    localStorage.removeItem('lookman_token');
    alert('Your admin session has expired. Please log in again.');
    window.location.reload();
    // Never resolves: the caller must not go on to show the change as saved while the page reloads
    return new Promise(() => {});
  }
  return res;
}
