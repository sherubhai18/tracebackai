import { frontendEnv, isBackendConfigured } from './env';
import { getSupabaseClient, readStoredAccessToken } from './supabase';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: Array<{ field?: string; issue: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Array<{ field?: string; issue: string }> = []
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    total_pages?: number;
    request_id?: string;
  };
}

async function getAccessToken(): Promise<string | null> {
  const fastToken = readStoredAccessToken();
  if (fastToken) {
    return fastToken;
  }
  const supabase = await getSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
    skipAuth?: boolean;
  } = {}
): Promise<ApiEnvelope<T>> {
  if (!isBackendConfigured()) {
    throw new ApiClientError(
      503,
      'BACKEND_URL_NOT_CONFIGURED',
      'Backend API URL (VITE_API_BASE_URL) is not configured in Vercel Environment Variables yet.'
    );
  }

  const baseUrl = frontendEnv.apiBaseUrl.replace(/\/+$/, '');
  const url = `${baseUrl}${path}`;

  const headers: Record<string, string> = {
    Accept: 'application/json'
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  if (!options.skipAuth) {
    const token = await getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the TRACEBACK AI server. Please check your connection and try again.'
    );
  }

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      'The server returned an unexpected response format.'
    );
  }

  const envelope = parsed as {
    success?: boolean;
    data?: T;
    meta?: ApiEnvelope<T>['meta'];
    error?: { code?: string; message?: string; details?: Array<{ field?: string; issue: string }> };
  };

  if (!response.ok || envelope.success === false) {
    throw new ApiClientError(
      response.status,
      envelope.error?.code ?? 'REQUEST_FAILED',
      envelope.error?.message ?? 'Request failed.',
      envelope.error?.details ?? []
    );
  }

  return {
    success: true,
    data: envelope.data as T,
    meta: envelope.meta
  };
}

export async function uploadImageSecurely(
  file: File,
  reportType: 'lost' | 'found',
  onStage?: (stage: 'authorizing' | 'uploading' | 'confirming') => void
): Promise<{ objectPath: string; previewUrl: string | null }> {
  const supabase = await getSupabaseClient();
  if (!supabase) {
    throw new ApiClientError(503, 'SERVICE_NOT_CONFIGURED', 'Supabase client is not configured.');
  }

  onStage?.('authorizing');
  const authRes = await apiRequest<{
    object_path: string;
    signed_url: string;
    token?: string;
    bucket: string;
  }>('/api/v1/media/upload-authorizations', {
    method: 'POST',
    body: {
      report_type: reportType,
      mime_type: file.type,
      file_size: file.size,
      file_name: file.name
    }
  });

  onStage?.('uploading');
  const { object_path, token, bucket } = authRes.data;

  if (token) {
    const { error: uploadErr } = await supabase.storage
      .from(bucket || 'item-photos')
      .uploadToSignedUrl(object_path, token, file, {
        contentType: file.type,
        upsert: false
      });

    if (uploadErr) {
      throw new ApiClientError(
        503,
        'STORAGE_UPLOAD_FAILED',
        uploadErr.message || 'Image upload to private storage failed.'
      );
    }
  } else {
    const putResp = await fetch(authRes.data.signed_url, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file
    });
    if (!putResp.ok) {
      throw new ApiClientError(503, 'STORAGE_UPLOAD_FAILED', 'Image upload to storage failed.');
    }
  }

  onStage?.('confirming');
  const confirmRes = await apiRequest<{
    confirmed: boolean;
    object_path: string;
    preview_url: string | null;
  }>('/api/v1/media/confirm-upload', {
    method: 'POST',
    body: { object_path }
  });

  return {
    objectPath: confirmRes.data.object_path,
    previewUrl: confirmRes.data.preview_url
  };
}
