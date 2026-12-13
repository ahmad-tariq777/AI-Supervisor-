import '../helpers/env.js';
import { once } from 'node:events';
import { createFakeUserModel } from './fakeUserModel.js';
import { createFakeProjectModel } from './fakeProjectModel.js';
import { createFakeTeamModel } from './fakeTeamModel.js';
import { createFakeNotificationModel } from './fakeNotificationModel.js';
import { createFakeAuditModel } from './fakeAuditModel.js';
import { createFakeAiJobModel } from './fakeAiJobModel.js';
import { createFakeAiInteractionLogModel } from './fakeAiInteractionLogModel.js';
import { createFakeDiscoveryProfileModel } from './fakeDiscoveryProfileModel.js';
import { createFakeIdeaModel } from './fakeIdeaModel.js';
import { createFakeSingletonModel } from './fakeSingletonModel.js';

const PATCHED = {
  User: ['findById', 'findByIdAndUpdate', 'updateOne', 'find', 'countDocuments', 'findOneAndUpdate'],
  Project: ['create', 'findById', 'find', 'countDocuments', 'findOneAndUpdate'],
  Team: ['find', 'findOne', 'countDocuments'],
  Notification: ['create', 'insertMany', 'find', 'findOne', 'countDocuments', 'updateOne', 'updateMany'],
  AuditLog: ['create', 'find', 'countDocuments'],
  AiJob: ['create', 'findById', 'find', 'findOneAndUpdate', 'countDocuments'],
  AiInteractionLog: ['create', 'find', 'countDocuments'],
  AiConfiguration: ['findOne', 'findOneAndUpdate'],
  SystemSettings: ['findOne', 'findOneAndUpdate'],
  DiscoveryProfile: ['create', 'findOne', 'findOneAndUpdate'],
  Idea: ['findOne', 'find', 'findOneAndUpdate', 'updateMany']
};

export async function startHarness() {
  const { createApp } = await import('../../src/app.js');
  const { User } = await import('../../src/modules/users/user.model.js');
  const { Project } = await import('../../src/modules/projects/project.model.js');
  const { Team } = await import('../../src/modules/teams/team.model.js');
  const { Notification } = await import('../../src/modules/notifications/notification.model.js');
  const { AuditLog } = await import('../../src/modules/admin/auditLog.model.js');
  const { AiJob } = await import('../../src/modules/aiGateway/aiJob.model.js');
  const { AiInteractionLog } = await import('../../src/modules/aiGateway/aiInteractionLog.model.js');
  const { AiConfiguration } = await import('../../src/modules/admin/aiConfiguration.model.js');
  const { SystemSettings } = await import('../../src/modules/admin/systemSettings.model.js');
  const { DiscoveryProfile } = await import('../../src/modules/discovery/discoveryProfile.model.js');
  const { Idea } = await import('../../src/modules/discovery/idea.model.js');
  const { tokenService } = await import('../../src/modules/auth/token.service.js');

  const userModel = createFakeUserModel();
  const projectModel = createFakeProjectModel();
  const teamModel = createFakeTeamModel();
  const notificationModel = createFakeNotificationModel();
  const auditModel = createFakeAuditModel();
  const aiJobModel = createFakeAiJobModel();
  const aiInteractionLogModel = createFakeAiInteractionLogModel();
  const aiConfigModel = createFakeSingletonModel();
  const settingsModel = createFakeSingletonModel();
  const discoveryModel = createFakeDiscoveryProfileModel();
  const ideaModel = createFakeIdeaModel();

  const targets = [
    [User, userModel, PATCHED.User],
    [Project, projectModel, PATCHED.Project],
    [Team, teamModel, PATCHED.Team],
    [Notification, notificationModel, PATCHED.Notification],
    [AuditLog, auditModel, PATCHED.AuditLog],
    [AiJob, aiJobModel, PATCHED.AiJob],
    [AiInteractionLog, aiInteractionLogModel, PATCHED.AiInteractionLog],
    [AiConfiguration, aiConfigModel, PATCHED.AiConfiguration],
    [SystemSettings, settingsModel, PATCHED.SystemSettings],
    [DiscoveryProfile, discoveryModel, PATCHED.DiscoveryProfile],
    [Idea, ideaModel, PATCHED.Idea]
  ];
  for (const [model, fake, methods] of targets) {
    for (const method of methods) {
      model[method] = (...args) => fake[method](...args);
    }
  }

  const server = createApp().listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;

  async function addUser(role, name = role) {
    return userModel.create({
      fullName: `Test ${name}`,
      email: `${name}@example.com`,
      passwordHash: 'unused',
      role
    });
  }

  async function request(path, { method = 'GET', user, body, token, headers: extraHeaders } = {}) {
    const headers = { ...extraHeaders };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const bearer = token ?? (user ? tokenService.signAccessToken(user) : null);
    if (bearer) headers.authorization = `Bearer ${bearer}`;
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await response.text();
    return {
      status: response.status,
      body: text ? JSON.parse(text) : null,
      headers: response.headers
    };
  }

  async function close() {
    await new Promise((resolve) => setTimeout(resolve, 50));
    server.close();
    for (const [model, , methods] of targets) {
      for (const method of methods) delete model[method];
    }
  }

  async function waitForAudit(count = 1, timeoutMs = 1000) {
    const deadline = Date.now() + timeoutMs;
    while (auditModel.entries.length < count && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    return auditModel.entries;
  }

  return {
    baseUrl: base,
    userModel,
    projectModel,
    teamModel,
    notificationModel,
    auditModel,
    aiJobModel,
    aiInteractionLogModel,
    aiConfigModel,
    settingsModel,
    discoveryModel,
    ideaModel,
    addUser,
    request,
    waitForAudit,
    close
  };
}
