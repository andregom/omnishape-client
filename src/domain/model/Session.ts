/**
 * Authenticated session held by the client (ADR-002 / ADR-003).
 * The refresh value is one-time use: every refresh returns a new one.
 */
export interface Session {
  readonly accessToken: string;
  readonly refreshToken: string;
  /**
   * Epoch milliseconds after which the access JWT is refreshed before use. Set a little
   * before the real expiry (see AuthService) so no request leaves with a dying token.
   */
  readonly refreshAt: number;
}
