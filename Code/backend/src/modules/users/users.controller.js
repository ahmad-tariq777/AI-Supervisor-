import { setAuditContext } from '../../middleware/auditLogger.js';
import { AUDIT_CATEGORY } from '../../shared/constants/auditActions.js';
import { asyncHandler } from '../../shared/utils/asyncHandler.js';
import { usersService } from './users.service.js';

export const getMe = asyncHandler(async (req, res) => {
  const user = await usersService.getProfile(req.user.id);
  res.status(200).json({ user });
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await usersService.updateProfile(req.user, req.body);
  req.log.info('users.profile_updated', { userId: req.user.id });
  res.status(200).json({ user });
});

export const changeMyPassword = asyncHandler(async (req, res) => {
  await usersService.changePassword(req.user.id, req.body);
  req.log.info('users.password_changed', { userId: req.user.id });
  res.status(204).end();
});

export const listUsers = asyncHandler(async (req, res) => {
  const result = await usersService.listUsers(req.query);
  res.status(200).json(result);
});

export const getUser = asyncHandler(async (req, res) => {
  const user = await usersService.getUser(req.params.id);
  res.status(200).json({ user });
});

export const updateUserStatus = asyncHandler(async (req, res) => {
  const { user, changed, before, after, reason } = await usersService.setStatus(
    req.user,
    req.params.id,
    req.body
  );
  setAuditContext(res, {
    targetId: user.id,
    metadata: { category: AUDIT_CATEGORY.ACCOUNT, changed, before, after, reason }
  });
  req.log.info('users.status_changed', { targetId: user.id, isActive: user.isActive, changed });
  res.status(200).json({ user });
});

export const updateUserRole = asyncHandler(async (req, res) => {
  const { user, change } = await usersService.changeRole(req.user, req.params.id, req.body);
  setAuditContext(res, {
    targetId: user.id,
    metadata: {
      category: change.category,
      before: { role: change.previousRole },
      after: { role: change.newRole },
      reason: change.reason
    }
  });
  req.log.info('users.role_changed', {
    targetId: user.id,
    category: change.category,
    previousRole: change.previousRole,
    newRole: change.newRole
  });
  res.status(200).json({ user, change });
});
