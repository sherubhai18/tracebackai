export type ApiErrorCode =
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN'
  | 'RESOURCE_NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'DUPLICATE_CLAIM'
  | 'DUPLICATE_MATCH'
  | 'INVALID_STATE_TRANSITION'
  | 'FILE_TOO_LARGE'
  | 'UNSUPPORTED_FILE_TYPE'
  | 'RATE_LIMITED'
  | 'AI_PROVIDER_UNAVAILABLE'
  | 'AI_OUTPUT_INVALID'
  | 'STORAGE_UNAVAILABLE'
  | 'SERVICE_NOT_CONFIGURED'
  | 'INTERNAL_ERROR';

export interface ErrorDetail {
  field?: string;
  issue: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ApiErrorCode;
  public readonly details: ErrorDetail[];

  constructor(
    statusCode: number,
    code: ApiErrorCode,
    message: string,
    details: ErrorDetail[] = []
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const Errors = {
  authRequired: (message = 'Authentication is required.') =>
    new AppError(401, 'AUTH_REQUIRED', message),
  forbidden: (message = 'You do not have permission to perform this action.') =>
    new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'The requested resource could not be found.') =>
    new AppError(404, 'RESOURCE_NOT_FOUND', message),
  validation: (message = 'Please check the submitted fields.', details: ErrorDetail[] = []) =>
    new AppError(400, 'VALIDATION_ERROR', message, details),
  duplicateClaim: (message = 'An active claim already exists for this match.') =>
    new AppError(409, 'DUPLICATE_CLAIM', message),
  duplicateMatch: (message = 'A candidate match already exists for these reports.') =>
    new AppError(409, 'DUPLICATE_MATCH', message),
  invalidTransition: (message = 'The requested workflow transition is not permitted.') =>
    new AppError(409, 'INVALID_STATE_TRANSITION', message),
  fileTooLarge: (message = 'Uploaded file exceeds the maximum allowed size of 5 MB.') =>
    new AppError(413, 'FILE_TOO_LARGE', message),
  unsupportedFileType: (
    message = 'Unsupported file type. Please upload an image file (JPEG, JPG, PNG, WebP, GIF, AVIF, BMP, or HEIC).'
  ) => new AppError(415, 'UNSUPPORTED_FILE_TYPE', message),
  rateLimited: (message = 'Too many requests. Please wait before trying again.') =>
    new AppError(429, 'RATE_LIMITED', message),
  aiUnavailable: (message = 'AI analysis provider is temporarily unavailable.') =>
    new AppError(502, 'AI_PROVIDER_UNAVAILABLE', message),
  aiInvalid: (message = 'AI provider returned invalid structured output.') =>
    new AppError(502, 'AI_OUTPUT_INVALID', message),
  storageUnavailable: (message = 'Image storage service is temporarily unavailable.') =>
    new AppError(503, 'STORAGE_UNAVAILABLE', message),
  notConfigured: (message = 'Backend service credentials are not configured.') =>
    new AppError(503, 'SERVICE_NOT_CONFIGURED', message),
  internal: (message = 'An unexpected server error occurred.') =>
    new AppError(500, 'INTERNAL_ERROR', message)
};
