// Which browser pages may open /fft (specs/006-sync-audio-visual/research.md R6). This is not
// authentication: it stops other websites from using a visitor's browser to take the connection slots.

/**
 * @param {{ origin?: string, host?: string, allowed?: string[] }} request
 *   origin: the Origin header (absent for command-line clients and tests)
 *   host: the Host header the request arrived with (nginx passes the original one)
 *   allowed: extra origins, from CORS_ORIGIN
 */
export function isOriginAllowed({ origin, host, allowed = [] }) {
  if (!origin) return true;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (host) {
    const hostname = String(host).toLowerCase().replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
    if (url.hostname.toLowerCase().replace(/^\[|\]$/g, "") === hostname) return true;
  }
  return allowed.map((o) => o.replace(/\/+$/, "")).includes(origin.replace(/\/+$/, ""));
}
