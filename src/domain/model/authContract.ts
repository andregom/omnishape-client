import type { components } from './generated/openapi';

/**
 * Auth/workspace DTOs of contracts/openapi-sync-v1.yaml (GENERATED: ./generated/openapi.ts).
 * Aliases only — see ADR-003.
 */
type Schemas = components['schemas'];

export type RegisterRequest = Schemas['RegisterRequest'];
export type LoginRequest = Schemas['LoginRequest'];
export type RefreshRequest = Schemas['RefreshRequest'];
export type TokenPairResponse = Schemas['TokenPairResponse'];
export type UserProfileResponse = Schemas['UserProfileResponse'];
export type WorkspaceResponse = Schemas['WorkspaceResponse'];
export type WorkspaceRole = Schemas['WorkspaceRole'];
export type ProblemDetail = Schemas['ProblemDetail'];
/** Stable machine-readable error discriminator (RFC 7807 extension `code`). */
export type ProblemCode = ProblemDetail['code'];
