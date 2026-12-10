import { Router } from 'express';
import { authorizeRole } from '../middleware/authorizeRole.js';
import type { RecoveryService } from '../modules/recoveries/recoveryService.js';
import type { DataRepository } from '../repositories/types.js';
import { registerAdminGovernanceRoutes } from './admin/governance.admin.js';
import { registerAdminMatchesRoutes } from './admin/matches.admin.js';
import { registerAdminRecoveriesRoutes } from './admin/recoveries.admin.js';
import { registerAdminReportsRoutes } from './admin/reports.admin.js';
import { registerAdminVerificationsRoutes } from './admin/verifications.admin.js';

/**
 * Composes all role-protected `/admin/*` domain sub-routers under `ADMIN` authorization.
 */
export function createAdminRouter(
  repo: DataRepository | null,
  recoveryService: RecoveryService | null
): Router {
  const router = Router();
  router.use(authorizeRole('ADMIN'));

  registerAdminGovernanceRoutes(router, repo);
  registerAdminReportsRoutes(router, repo);
  registerAdminMatchesRoutes(router, repo);
  registerAdminVerificationsRoutes(router, repo);
  registerAdminRecoveriesRoutes(router, repo, recoveryService);

  return router;
}
