import {
  LoginRequest,
  RegisterRequest,
  TokenPairResponse,
  UserProfileResponse,
} from '../model/authContract';

/**
 * Outbound port: account/session endpoints of contracts/openapi-sync-v1.yaml (/api/v1/auth).
 * Failures are RemoteError.
 */
export interface IAuthGateway {
  register(request: RegisterRequest): Promise<UserProfileResponse>;
  login(request: LoginRequest): Promise<TokenPairResponse>;
  refresh(refreshToken: string): Promise<TokenPairResponse>;
  logout(refreshToken: string): Promise<void>;
  /** Requires an authenticated transport (Bearer attached by the adapter). */
  currentUser(): Promise<UserProfileResponse>;
}
