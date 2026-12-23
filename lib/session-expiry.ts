export const EXPIRED_SIGN_IN = '/login?expired=1';

// The backend's own words for a portal session it no longer accepts. Other 401s (a refused API key,
// a wrong password) say nothing about the session and must not sign anyone out.
const SESSION_OVER = new Set(['Token has expired', 'Invalid token']);

/** True when a refused request carried the session this browser still holds, and that session is over. */
export function isSessionOver(status: unknown, detail: unknown, sentAuthorization: unknown, storedToken: string | null) {
  return (
    status === 401 &&
    typeof detail === 'string' &&
    SESSION_OVER.has(detail) &&
    // A late answer to an older session must not end the one that replaced it.
    Boolean(storedToken) &&
    sentAuthorization === `Bearer ${storedToken}`
  );
}
