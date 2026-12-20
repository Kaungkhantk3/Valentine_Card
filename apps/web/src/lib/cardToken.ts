// Edit-token storage for cards created on this device.
// Single place that touches localStorage for tokens (key format unchanged
// from earlier versions so previously stored tokens keep working).

const TOKEN_RE = /^[A-Za-z0-9_-]{16,256}$/;
const SLUG_RE = /^[A-Za-z0-9_-]{1,32}$/;

function key(slug: string): string {
  return `card_${slug}_editToken`;
}

export function getCardToken(slug: string | undefined): string | null {
  if (!slug) return null;
  try {
    return localStorage.getItem(key(slug));
  } catch {
    return null; // storage disabled (private mode, blocked cookies)
  }
}

export function setCardToken(slug: string, token: string): void {
  try {
    localStorage.setItem(key(slug), token);
  } catch {
    // ignore: the manage link still works when opened again
  }
}

export function clearCardToken(slug: string): void {
  try {
    localStorage.removeItem(key(slug));
  } catch {
    // ignore
  }
}

/** Manage link: the token lives in the fragment, which is never sent to servers. */
export function buildManageUrl(slug: string, token: string): string {
  return `${window.location.origin}/c/${encodeURIComponent(slug)}#t=${encodeURIComponent(token)}`;
}

/**
 * On app load: if the URL is /c/:slug#t=<token>, store the token and strip the
 * fragment from the address bar / history so it is not shared by accident.
 */
export function captureTokenFromLocation(): void {
  const { pathname, search, hash } = window.location;
  const m = /^\/c\/([^/]+)\/?$/.exec(pathname);
  if (!m || !hash) return;

  const token = new URLSearchParams(hash.slice(1)).get("t");
  if (token === null) return;

  let slug = "";
  try {
    slug = decodeURIComponent(m[1]);
  } catch {
    // malformed escape -> just strip the fragment below
  }
  if (SLUG_RE.test(slug) && TOKEN_RE.test(token)) {
    setCardToken(slug, token);
  }
  window.history.replaceState(window.history.state, "", pathname + search);
}
