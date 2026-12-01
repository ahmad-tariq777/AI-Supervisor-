import { AppError } from '../../shared/errors/AppError.js';
import { ROLE_CHANGE_CATEGORY } from '../../shared/constants/auditActions.js';
import { ROLES } from '../../shared/constants/roles.js';
import { hashPassword, verifyPassword } from '../../shared/utils/password.js';
import { escapeRegex, skipFor } from '../../shared/utils/pagination.js';
import { User } from './user.model.js';
import { adminUser, publicUser } from './user.presenter.js';

const STALE_MESSAGE = 'The account was changed by someone else. Reload and try again.';

export function createUsersService({
  userModel,
  hash = hashPassword,
  verify = verifyPassword
}) {
  async function getProfile(userId) {
    const user = await userModel.findById(userId);
    if (!user) throw AppError.notFound('User not found');
    return publicUser(user);
  }

  async function updateProfile(actor, { fullName, profile }) {
    const changes = {};

    if (fullName !== undefined) {
      changes.fullName = fullName;
    }

    if (profile?.skills !== undefined) {
      if (actor.role !== ROLES.STUDENT) {
        throw AppError.forbidden('Only students can store technical skills');
      }
      changes['profile.skills'] = profile.skills;
    }

    const user = await userModel.findByIdAndUpdate(
      actor.id,
      { $set: changes },
      { new: true, runValidators: true }
    );
    if (!user) throw AppError.notFound('User not found');
    return publicUser(user);
  }

  async function changePassword(userId, { currentPassword, newPassword }) {
    const user = await userModel.findById(userId).select('+passwordHash');
    if (!user) throw AppError.notFound('User not found');

    const matches = await verify(currentPassword, user.passwordHash);
    if (!matches) {
      throw AppError.validation('The request is not valid', [
        { source: 'body', field: 'currentPassword', message: 'Current password is incorrect' }
      ]);
    }

    if (currentPassword === newPassword) {
      throw AppError.validation('The request is not valid', [
        {
          source: 'body',
          field: 'newPassword',
          message: 'New password must be different from the current password'
        }
      ]);
    }

    const passwordHash = await hash(newPassword);
    await userModel.updateOne(
      { _id: user._id },
      { $set: { passwordHash, refreshSessions: [] } }
    );
  }

  function assertManageable(actor, target) {
    if (String(actor.id) === String(target.id ?? target._id)) {
      throw AppError.forbidden('You cannot change your own account here');
    }
    if (target.role === ROLES.SUPER_ADMIN) {
      throw AppError.forbidden('The Super Admin account cannot be changed');
    }
  }

  async function findManageable(actor, userId) {
    const target = await userModel.findById(userId);
    if (!target) throw AppError.notFound('User not found');
    assertManageable(actor, target);
    return target;
  }

  async function listUsers({ search, role, isActive, page = 1, limit = 20 } = {}) {
    const pattern = search ? new RegExp(escapeRegex(search), 'i') : null;
    const filter = {
      ...(role ? { role } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(pattern ? { $or: [{ fullName: pattern }, { email: pattern }] } : {})
    };

    const [users, total] = await Promise.all([
      userModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skipFor(page, limit))
        .limit(limit),
      userModel.countDocuments(filter)
    ]);

    return { users: users.map(adminUser), page, limit, total };
  }

  async function getUser(userId) {
    const user = await userModel.findById(userId);
    if (!user) throw AppError.notFound('User not found');
    return adminUser(user);
  }

  async function setStatus(actor, userId, { isActive, reason }) {
    const target = await findManageable(actor, userId);
    const before = { isActive: target.isActive };
    const after = { isActive };

    if (target.isActive === isActive) {
      return { user: adminUser(target), changed: false, before, after, reason: reason ?? null };
    }

    const changes = isActive ? { isActive: true } : { isActive: false, refreshSessions: [] };
    const updated = await userModel.findOneAndUpdate(
      { _id: userId, isActive: target.isActive },
      { $set: changes },
      { new: true, runValidators: true }
    );
    if (!updated) throw AppError.conflict(STALE_MESSAGE);

    return { user: adminUser(updated), changed: true, before, after, reason: reason ?? null };
  }

  function categoryOf(previousRole, newRole) {
    if (newRole === ROLES.SUB_ADMIN) return ROLE_CHANGE_CATEGORY.PROMOTION;
    if (previousRole === ROLES.SUB_ADMIN) return ROLE_CHANGE_CATEGORY.DEMOTION;
    return ROLE_CHANGE_CATEGORY.ROLE_CHANGE;
  }

  async function changeRole(actor, userId, { role, reason }) {
    const target = await findManageable(actor, userId);

    if (target.role === role) {
      throw AppError.conflict('The user already has this role', [
        { source: 'body', field: 'role', message: 'The user already has this role' }
      ]);
    }

    const previousRole = target.role;
    const updated = await userModel.findOneAndUpdate(
      { _id: userId, role: previousRole },
      { $set: { role } },
      { new: true, runValidators: true }
    );
    if (!updated) throw AppError.conflict(STALE_MESSAGE);

    return {
      user: adminUser(updated),
      change: {
        category: categoryOf(previousRole, role),
        previousRole,
        newRole: role,
        reason: reason ?? null
      }
    };
  }

  return {
    getProfile,
    updateProfile,
    changePassword,
    listUsers,
    getUser,
    setStatus,
    changeRole
  };
}

export const usersService = createUsersService({ userModel: User });
