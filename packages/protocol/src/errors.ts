export const OkayErrorCode = {
  INVALID_MANIFEST: 'INVALID_MANIFEST',
  INVALID_SIGNATURE: 'INVALID_SIGNATURE',
  PACKAGE_REVOKED: 'PACKAGE_REVOKED',
  PACKAGE_NOT_INSTALLED: 'PACKAGE_NOT_INSTALLED',
  BLOB_HASH_MISMATCH: 'BLOB_HASH_MISMATCH',
  BLOB_NOT_FOUND: 'BLOB_NOT_FOUND',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  PERMISSION_NOT_DECLARED: 'PERMISSION_NOT_DECLARED',
  PATH_OUTSIDE_WORKSPACE: 'PATH_OUTSIDE_WORKSPACE',
  RUNTIME_UNAVAILABLE: 'RUNTIME_UNAVAILABLE',
  EXECUTION_FAILED: 'EXECUTION_FAILED',
  ABORTED: 'ABORTED',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INSUFFICIENT_CREDITS: 'INSUFFICIENT_CREDITS',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  WEB_FALLBACK_DESKTOP_REQUIRED: 'WEB_FALLBACK_DESKTOP_REQUIRED',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  UPSTREAM_ERROR: 'UPSTREAM_ERROR',
} as const

export type OkayErrorCode = (typeof OkayErrorCode)[keyof typeof OkayErrorCode]

export interface OkayErrorShape {
  name: 'OkayError'
  code: OkayErrorCode
  message: string
  retryable: boolean
  details?: Record<string, unknown>
}

export class OkayError extends Error {
  readonly code: OkayErrorCode
  readonly retryable: boolean
  readonly details?: Record<string, unknown>

  constructor(
    code: OkayErrorCode,
    message: string,
    opts?: { retryable?: boolean; details?: Record<string, unknown>; cause?: unknown },
  ) {
    super(message, opts?.cause !== undefined ? { cause: opts.cause } : undefined)
    this.name = 'OkayError'
    this.code = code
    this.retryable = opts?.retryable ?? false
    this.details = opts?.details
  }

  toJSON(): OkayErrorShape {
    return {
      name: 'OkayError',
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(this.details ? { details: this.details } : {}),
    }
  }

  static fromJSON(raw: unknown): OkayError {
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'code' in raw &&
      'message' in raw
    ) {
      const obj = raw as Partial<OkayErrorShape>
      return new OkayError(
        (obj.code as OkayErrorCode) ?? OkayErrorCode.EXECUTION_FAILED,
        String(obj.message ?? 'Unknown error'),
        { retryable: Boolean(obj.retryable), details: obj.details },
      )
    }
    return new OkayError(OkayErrorCode.EXECUTION_FAILED, String(raw))
  }
}
