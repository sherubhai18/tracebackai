import { ApiRole, ProfileRecord } from './domain.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: ApiRole;
  dbRole: 'user' | 'admin';
  profile: ProfileRecord;
}

export interface PaginationParams {
  page: number;
  limit: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
  request_id?: string;
}
