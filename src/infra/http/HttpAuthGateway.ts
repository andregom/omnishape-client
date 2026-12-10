import {
  LoginRequest,
  RefreshRequest,
  RegisterRequest,
  TokenPairResponse,
  UserProfileResponse,
} from '../../domain/model/authContract';
import { IAuthGateway } from '../../domain/port/IAuthGateway';
import { ApiClient } from './ApiClient';

/** HTTP adapter for IAuthGateway (contracts/openapi-sync-v1.yaml, tag `auth`). */
export class HttpAuthGateway implements IAuthGateway {
  constructor(private readonly api: ApiClient) {}

  register(request: RegisterRequest): Promise<UserProfileResponse> {
    return this.api.post('/api/v1/auth/register', { body: request, auth: false });
  }

  login(request: LoginRequest): Promise<TokenPairResponse> {
    return this.api.post('/api/v1/auth/login', { body: request, auth: false });
  }

  refresh(refreshToken: string): Promise<TokenPairResponse> {
    const body: RefreshRequest = { refreshToken };
    return this.api.post('/api/v1/auth/refresh', { body, auth: false });
  }

  async logout(refreshToken: string): Promise<void> {
    const body: RefreshRequest = { refreshToken };
    await this.api.post<void>('/api/v1/auth/logout', { body });
  }

  currentUser(): Promise<UserProfileResponse> {
    return this.api.get('/api/v1/auth/me');
  }
}
