/**
 * What an authenticated transport needs from the session layer. Implemented by
 * AuthService; consumed by the HTTP adapter (dependency points inward).
 */
export interface IAccessTokenProvider {
  /** A non-expired access JWT, refreshing first if needed; null when logged out. */
  accessToken(): Promise<string | null>;
  /** Force a refresh after a 401. Resolves null when the session is gone. */
  refreshAccessToken(): Promise<string | null>;
}
