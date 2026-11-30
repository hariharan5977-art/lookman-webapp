const GUARD_OVERLAY_ID = 'lookman-inspect-guard';
const GUARD_FLAG = '__LOOKMAN_ANTI_INSPECT_INITIALIZED__';

function isEditableTarget(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function isBlockedInspectShortcut(e) {
  const key = (e.key || '').toUpperCase();
  const code = e.keyCode || e.which || 0;
  const ctrlOrMeta = e.ctrlKey || e.metaKey;

  if (key === 'F12' || code === 123) return true;

  if (ctrlOrMeta && e.shiftKey && ['I', 'J', 'C', 'K', 'E', 'S'].includes(key)) {
    return true;
  }

  if (ctrlOrMeta && e.altKey && ['I', 'J', 'C', 'U'].includes(key)) {
    return true;
  }

  if (ctrlOrMeta && !e.shiftKey && !e.altKey && (key === 'U' || key === 'S')) {
    return true;
  }

  return false;
}

function detectDockedDevTools() {
  if (typeof window === 'undefined') return false;
  if (!window.outerWidth || !window.outerHeight || !window.innerWidth || !window.innerHeight) {
    return false;
  }

  const widthDiff = window.outerWidth - window.innerWidth;
  const heightDiff = window.outerHeight - window.innerHeight;
  const widthRatio = window.outerWidth / window.innerWidth;
  const heightRatio = window.outerHeight / window.innerHeight;

  const sideDocked = widthDiff > 160 && widthRatio - heightRatio > 0.14;
  const bottomDocked = heightDiff > 220 && heightRatio - widthRatio > 0.14;

  return sideDocked || bottomDocked;
}

function detectDebuggerPause() {
  if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return false;

  const start = performance.now();
  try {
    (function () {}).constructor('debugger')();
  } catch {
    return false;
  }
  return performance.now() - start > 100;
}

function buildOverlayElement() {
  const overlay = document.createElement('div');
  overlay.id = GUARD_OVERLAY_ID;
  overlay.setAttribute('role', 'alert');
  overlay.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147483647',
    'display:flex',
    'flex-direction:column',
    'align-items:center',
    'justify-content:center',
    'padding:24px',
    'text-align:center',
    'background:rgba(10, 15, 30, 0.97)',
    'color:#ffffff',
    'font-family:Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    'user-select:none',
    '-webkit-user-select:none',
  ].join(';');

  const card = document.createElement('div');
  card.style.cssText = [
    'max-width:460px',
    'width:100%',
    'padding:32px 28px',
    'border-radius:20px',
    'background:#12182b',
    'border:1px solid rgba(234, 0, 4, 0.45)',
    'box-shadow:0 24px 60px rgba(0, 0, 0, 0.55)',
  ].join(';');

  const badge = document.createElement('div');
  badge.textContent = 'SECURITY PROTECTION';
  badge.style.cssText = [
    'display:inline-block',
    'padding:5px 14px',
    'margin-bottom:14px',
    'border-radius:999px',
    'background:rgba(234, 0, 4, 0.18)',
    'color:#ff5c60',
    'font-size:11px',
    'font-weight:700',
    'letter-spacing:0.1em',
  ].join(';');

  const heading = document.createElement('h2');
  heading.textContent = 'Inspection Is Disabled';
  heading.style.cssText = 'margin:0 0 10px;font-size:22px;font-weight:800;color:#ffffff;';

  const body = document.createElement('p');
  body.textContent = 'Developer tools and page inspection are restricted on Lookman Distribution. Please close Developer Tools to continue browsing.';
  body.style.cssText = 'margin:0;font-size:14px;line-height:1.6;color:#cbd5e1;';

  card.appendChild(badge);
  card.appendChild(heading);
  card.appendChild(body);
  overlay.appendChild(card);

  return overlay;
}

export function initAntiInspect() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window[GUARD_FLAG]) return;
  window[GUARD_FLAG] = true;

  let isLocked = false;

  const setRootProtected = (locked) => {
    const root = document.getElementById('root');
    if (root) {
      root.style.visibility = locked ? 'hidden' : '';
      root.style.pointerEvents = locked ? 'none' : '';
      root.style.filter = locked ? 'blur(18px)' : '';
    }
  };

  const lockPage = () => {
    if (!isLocked) {
      isLocked = true;
      setRootProtected(true);
      try {
        console.clear();
      } catch {
        // Ignore console errors
      }
    }
    if (!document.getElementById(GUARD_OVERLAY_ID) && document.body) {
      document.body.appendChild(buildOverlayElement());
    }
  };

  const unlockPage = () => {
    if (!isLocked) return;
    isLocked = false;
    setRootProtected(false);
    const existing = document.getElementById(GUARD_OVERLAY_ID);
    if (existing) {
      existing.remove();
    }
  };

  document.addEventListener(
    'contextmenu',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      return false;
    },
    true
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (isBlockedInspectShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
      return undefined;
    },
    true
  );

  document.addEventListener(
    'dragstart',
    (e) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    },
    true
  );

  document.addEventListener(
    'selectstart',
    (e) => {
      if (!isEditableTarget(e.target)) {
        e.preventDefault();
      }
    },
    true
  );

  ['copy', 'cut'].forEach((evt) => {
    document.addEventListener(
      evt,
      (e) => {
        if (!isEditableTarget(e.target)) {
          e.preventDefault();
        }
      },
      true
    );
  });

  const checkDevTools = () => {
    if (detectDockedDevTools() || detectDebuggerPause()) {
      lockPage();
    } else {
      unlockPage();
    }
  };

  window.addEventListener('resize', () => {
    if (detectDockedDevTools()) {
      lockPage();
    } else if (isLocked && !detectDebuggerPause()) {
      unlockPage();
    }
  });

  if (typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      if (isLocked && document.body && !document.getElementById(GUARD_OVERLAY_ID)) {
        document.body.appendChild(buildOverlayElement());
        setRootProtected(true);
      }
    });
    if (document.documentElement) {
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  window.setInterval(checkDevTools, 1500);

  if (import.meta.env && import.meta.env.PROD && typeof console !== 'undefined') {
    const noop = () => {};
    ['log', 'info', 'debug', 'table', 'dir', 'trace'].forEach((method) => {
      try {
        console[method] = noop;
      } catch {
        // Ignore non-writable console properties
      }
    });
  }
}
