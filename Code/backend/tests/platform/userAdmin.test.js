import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeUserModel } from '../helpers/fakeUserModel.js';
import { createUsersService } from '../../src/modules/users/users.service.js';
import {
  listUsersQuerySchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
  userIdParamSchema
} from '../../src/modules/users/users.validators.js';
import { ErrorCodes } from '../../src/shared/errors/errorCodes.js';
import { ROLES } from '../../src/shared/constants/roles.js';
import { ROLE_CHANGE_CATEGORY } from '../../src/shared/constants/auditActions.js';

async function setup() {
  const userModel = createFakeUserModel();
  const service = createUsersService({ userModel });
  const make = (role, name, extra = {}) =>
    userModel.create({
      fullName: `Person ${name}`,
      email: `${name}@example.com`,
      passwordHash: 'unused',
      role,
      ...extra
    });

  const superAdmin = await make(ROLES.SUPER_ADMIN, 'root');
  const subAdmin = await make(ROLES.SUB_ADMIN, 'ops');
  const supervisor = await make(ROLES.SUPERVISOR, 'prof');
  const ada = await make(ROLES.STUDENT, 'ada');
  const grace = await make(ROLES.STUDENT, 'grace', { isActive: false });
  const actor = { id: superAdmin.id, role: ROLES.SUPER_ADMIN };

  return { userModel, service, make, superAdmin, subAdmin, supervisor, ada, grace, actor };
}

test('listUsers returns admin fields without secrets, newest first', async () => {
  const { service } = await setup();
  const result = await service.listUsers({});
  assert.equal(result.total, 5);
  assert.equal(result.users[0].email, 'grace@example.com');
  for (const user of result.users) {
    assert.ok(user.createdAt);
    assert.equal('passwordHash' in user, false);
    assert.equal('refreshSessions' in user, false);
  }
});

test('listUsers filters by role and by active state', async () => {
  const { service } = await setup();
  const students = await service.listUsers({ role: ROLES.STUDENT });
  assert.equal(students.total, 2);
  const inactive = await service.listUsers({ isActive: false });
  assert.deepEqual(inactive.users.map((user) => user.email), ['grace@example.com']);
  const activeStudents = await service.listUsers({ role: ROLES.STUDENT, isActive: true });
  assert.deepEqual(activeStudents.users.map((user) => user.email), ['ada@example.com']);
});

test('listUsers searches name and email without regex injection', async () => {
  const { service } = await setup();
  const byName = await service.listUsers({ search: 'PERSON GRACE' });
  assert.deepEqual(byName.users.map((user) => user.email), ['grace@example.com']);
  const byEmail = await service.listUsers({ search: 'ops@' });
  assert.deepEqual(byEmail.users.map((user) => user.email), ['ops@example.com']);
  const dot = await service.listUsers({ search: '.*' });
  assert.equal(dot.total, 0);
});

test('listUsers paginates', async () => {
  const { service } = await setup();
  const first = await service.listUsers({ page: 1, limit: 2 });
  const third = await service.listUsers({ page: 3, limit: 2 });
  assert.equal(first.users.length, 2);
  assert.equal(third.users.length, 1);
  assert.equal(third.total, 5);
});

test('getUser returns one user or not found', async () => {
  const { service, ada } = await setup();
  assert.equal((await service.getUser(ada.id)).email, 'ada@example.com');
  await assert.rejects(() => service.getUser('missing'), { code: ErrorCodes.NOT_FOUND });
});

test('deactivating an account ends its refresh sessions', async () => {
  const { service, ada, actor } = await setup();
  ada.refreshSessions = [{ tokenHash: 'a', expiresAt: new Date() }];
  const result = await service.setStatus(actor, ada.id, { isActive: false, reason: 'Left the programme' });
  assert.equal(result.changed, true);
  assert.equal(result.user.isActive, false);
  assert.deepEqual(result.before, { isActive: true });
  assert.deepEqual(result.after, { isActive: false });
  assert.equal(result.reason, 'Left the programme');
  assert.deepEqual(ada.refreshSessions, []);
});

test('reactivating restores access', async () => {
  const { service, grace, actor } = await setup();
  const result = await service.setStatus(actor, grace.id, { isActive: true });
  assert.equal(result.changed, true);
  assert.equal(grace.isActive, true);
});

test('setting the state an account already has changes nothing', async () => {
  const { service, ada, actor } = await setup();
  ada.refreshSessions = [{ tokenHash: 'keep', expiresAt: new Date() }];
  const result = await service.setStatus(actor, ada.id, { isActive: true });
  assert.equal(result.changed, false);
  assert.equal(ada.refreshSessions.length, 1);
});

test('the Super Admin cannot deactivate their own account or another Super Admin', async () => {
  const { service, make, superAdmin, actor } = await setup();
  await assert.rejects(() => service.setStatus(actor, superAdmin.id, { isActive: false }), {
    code: ErrorCodes.FORBIDDEN
  });
  const other = await make(ROLES.SUPER_ADMIN, 'root2');
  await assert.rejects(() => service.setStatus(actor, other.id, { isActive: false }), {
    code: ErrorCodes.FORBIDDEN
  });
  assert.equal(other.isActive, true);
});

test('status change reports a missing user', async () => {
  const { service, actor } = await setup();
  await assert.rejects(() => service.setStatus(actor, 'missing', { isActive: false }), {
    code: ErrorCodes.NOT_FOUND
  });
});

test('a concurrent status change is reported as a conflict', async () => {
  const { service, ada, userModel, actor } = await setup();
  const original = userModel.findOneAndUpdate;
  userModel.findOneAndUpdate = async () => null;
  await assert.rejects(() => service.setStatus(actor, ada.id, { isActive: false }), {
    code: ErrorCodes.CONFLICT
  });
  userModel.findOneAndUpdate = original;
  assert.equal(ada.isActive, true);
});

test('promoting a registered user to Sub Admin is recorded as a promotion', async () => {
  const { service, ada, actor } = await setup();
  const { user, change } = await service.changeRole(actor, ada.id, {
    role: ROLES.SUB_ADMIN,
    reason: 'Runs day-to-day operations'
  });
  assert.equal(user.role, ROLES.SUB_ADMIN);
  assert.equal(ada.role, ROLES.SUB_ADMIN);
  assert.deepEqual(change, {
    category: ROLE_CHANGE_CATEGORY.PROMOTION,
    previousRole: ROLES.STUDENT,
    newRole: ROLES.SUB_ADMIN,
    reason: 'Runs day-to-day operations'
  });
});

test('demoting a Sub Admin returns them to the chosen role as a demotion', async () => {
  const { service, subAdmin, actor } = await setup();
  const { user, change } = await service.changeRole(actor, subAdmin.id, { role: ROLES.STUDENT });
  assert.equal(user.role, ROLES.STUDENT);
  assert.equal(change.category, ROLE_CHANGE_CATEGORY.DEMOTION);
  assert.equal(change.previousRole, ROLES.SUB_ADMIN);
  assert.equal(change.reason, null);
});

test('assigning the Supervisor role is a plain role change', async () => {
  const { service, ada, actor } = await setup();
  const { change } = await service.changeRole(actor, ada.id, { role: ROLES.SUPERVISOR });
  assert.equal(change.category, ROLE_CHANGE_CATEGORY.ROLE_CHANGE);
});

test('moving between Supervisor and Student keeps the category role_change', async () => {
  const { service, supervisor, actor } = await setup();
  const { change } = await service.changeRole(actor, supervisor.id, { role: ROLES.STUDENT });
  assert.equal(change.category, ROLE_CHANGE_CATEGORY.ROLE_CHANGE);
});

test('giving a user the role they already have is a conflict', async () => {
  const { service, ada, actor } = await setup();
  await assert.rejects(() => service.changeRole(actor, ada.id, { role: ROLES.STUDENT }), {
    code: ErrorCodes.CONFLICT
  });
});

test('the Super Admin account and the actor themself cannot have their role changed', async () => {
  const { service, make, superAdmin, actor } = await setup();
  await assert.rejects(() => service.changeRole(actor, superAdmin.id, { role: ROLES.STUDENT }), {
    code: ErrorCodes.FORBIDDEN
  });
  const other = await make(ROLES.SUPER_ADMIN, 'root2');
  await assert.rejects(() => service.changeRole(actor, other.id, { role: ROLES.STUDENT }), {
    code: ErrorCodes.FORBIDDEN
  });
  assert.equal(other.role, ROLES.SUPER_ADMIN);
});

test('a role changed by someone else in the meantime is a conflict', async () => {
  const { service, ada, userModel, actor } = await setup();
  const original = userModel.findOneAndUpdate;
  userModel.findOneAndUpdate = async () => null;
  await assert.rejects(() => service.changeRole(actor, ada.id, { role: ROLES.SUPERVISOR }), {
    code: ErrorCodes.CONFLICT
  });
  userModel.findOneAndUpdate = original;
  assert.equal(ada.role, ROLES.STUDENT);
});

test('role validator rejects super_admin, unknown roles and unknown fields', () => {
  assert.equal(updateUserRoleSchema.safeParse({ role: ROLES.SUB_ADMIN }).success, true);
  assert.equal(updateUserRoleSchema.safeParse({ role: ROLES.SUPER_ADMIN }).success, false);
  assert.equal(updateUserRoleSchema.safeParse({ role: 'owner' }).success, false);
  assert.equal(updateUserRoleSchema.safeParse({}).success, false);
  assert.equal(updateUserRoleSchema.safeParse({ role: ROLES.STUDENT, isActive: false }).success, false);
  assert.equal(updateUserRoleSchema.safeParse({ role: ROLES.STUDENT, reason: 'x' }).success, false);
});

test('status validator needs a real boolean', () => {
  assert.equal(updateUserStatusSchema.safeParse({ isActive: false }).success, true);
  assert.equal(updateUserStatusSchema.safeParse({ isActive: 'false' }).success, false);
  assert.equal(updateUserStatusSchema.safeParse({}).success, false);
  assert.equal(updateUserStatusSchema.safeParse({ isActive: true, role: 'student' }).success, false);
});

test('list query validator parses filters and limits the page size', () => {
  const parsed = listUsersQuerySchema.parse({ isActive: 'false', role: ROLES.STUDENT, limit: '10' });
  assert.equal(parsed.isActive, false);
  assert.equal(parsed.limit, 10);
  assert.equal(parsed.page, 1);
  assert.equal(listUsersQuerySchema.safeParse({ limit: '500' }).success, false);
  assert.equal(listUsersQuerySchema.safeParse({ role: 'owner' }).success, false);
  assert.equal(listUsersQuerySchema.safeParse({ isActive: 'maybe' }).success, false);
});

test('user id parameter must look like an object id', () => {
  assert.equal(userIdParamSchema.safeParse({ id: 'a'.repeat(24) }).success, true);
  assert.equal(userIdParamSchema.safeParse({ id: 'me' }).success, false);
});
