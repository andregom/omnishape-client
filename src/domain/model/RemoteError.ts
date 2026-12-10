import type { ProblemCode } from './authContract';

/** Transport-independent failure codes: the contract's RFC 7807 codes plus client-side ones. */
export type RemoteErrorCode = NonNullable<ProblemCode> | 'network' | 'unknown';

/**
 * Error raised by any outbound port talking to the server. Callers decide by `code`
 * (stable, from contracts/openapi-sync-v1.yaml), never by message text.
 */
export class RemoteError extends Error {
  constructor(
    readonly code: RemoteErrorCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'RemoteError';
  }
}
