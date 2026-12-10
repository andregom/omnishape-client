import type { ProblemDetail } from '../../domain/model/authContract';
import type { paths } from '../../domain/model/generated/openapi';
import { RemoteError, RemoteErrorCode } from '../../domain/model/RemoteError';
import { IAccessTokenProvider } from '../../domain/port/IAccessTokenProvider';

/** Only paths declared in contracts/openapi-sync-v1.yaml compile (renaming one breaks the build). */
export type ApiPath = keyof paths;

export interface RequestOptions {
  readonly body?: unknown;
  readonly query?: Readonly<Record<string, string | number>>;
  /** Attach the Bearer JWT and refresh-and-retry once on 401. Default true. */
  readonly auth?: boolean;
}

type FetchFn = typeof fetch;

/**
 * Single HTTP transport for every gateway (ADR-003 D5): Bearer attachment, one
 * refresh-and-retry on 401, and RFC 7807 bodies mapped to RemoteError by `code`.
 */
export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly tokens: IAccessTokenProvider,
    private readonly fetchFn: FetchFn = (input, init) => fetch(input, init),
  ) {}

  get<T>(path: ApiPath, options: RequestOptions = {}): Promise<T> {
    return this.request<T>('GET', path, options);
  }

  post<T>(path: ApiPath, options: RequestOptions = {}): Promise<T> {
    return this.request<T>('POST', path, options);
  }

  private async request<T>(method: string, path: ApiPath, options: RequestOptions): Promise<T> {
    const auth = options.auth ?? true;
    const token = auth ? await this.tokens.accessToken() : null;
    let response = await this.send(method, path, options, token);

    if (response.status === 401 && auth && token !== null) {
      const renewed = await this.tokens.refreshAccessToken();
      if (renewed !== null) response = await this.send(method, path, options, renewed);
    }

    if (!response.ok) throw await toRemoteError(response);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  private async send(
    method: string,
    path: ApiPath,
    options: RequestOptions,
    token: string | null,
  ): Promise<Response> {
    const query = options.query
      ? `?${new URLSearchParams(
          Object.entries(options.query).map(([k, v]) => [k, String(v)]),
        ).toString()}`
      : '';
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (token !== null) headers.Authorization = `Bearer ${token}`;

    try {
      return await this.fetchFn(`${this.baseUrl}${path}${query}`, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch (e) {
      throw new RemoteError('network', 0, e instanceof Error ? e.message : 'Network error');
    }
  }
}

async function toRemoteError(response: Response): Promise<RemoteError> {
  let problem: Partial<ProblemDetail> = {};
  try {
    problem = (await response.json()) as Partial<ProblemDetail>;
  } catch {
    // non-JSON error body (proxy, gateway): fall back to the status
  }
  const code: RemoteErrorCode = problem.code ?? (response.status === 401 ? 'unauthorized' : 'unknown');
  return new RemoteError(code, response.status, problem.detail ?? problem.title ?? `HTTP ${response.status}`);
}
