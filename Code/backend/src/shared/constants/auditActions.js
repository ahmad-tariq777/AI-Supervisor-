export const AUDIT_ACTION = Object.freeze({
  AUTH_REGISTER: 'auth.register',
  AUTH_LOGIN: 'auth.login',
  AUTH_PASSWORD_CHANGE: 'auth.password_change',
  PROFILE_UPDATE: 'users.profile_update',
  USER_STATUS_CHANGE: 'users.status_change',
  USER_ROLE_CHANGE: 'users.role_change',
  PROJECT_CREATE: 'projects.create',
  IDEA_SUBMIT: 'ideas.submit',
  AI_CONFIG_UPDATE: 'admin.ai_config_update',
  SETTINGS_UPDATE: 'admin.settings_update',
  CERTIFICATE_REISSUE: 'certificates.reissue',
  CERTIFICATE_REVOKE: 'certificates.revoke'
});

export const AUDIT_OUTCOME = Object.freeze({
  SUCCESS: 'success',
  FAILURE: 'failure'
});

export const AUDIT_OUTCOME_VALUES = Object.freeze(Object.values(AUDIT_OUTCOME));

export const ROLE_CHANGE_CATEGORY = Object.freeze({
  PROMOTION: 'promotion',
  DEMOTION: 'demotion',
  ROLE_CHANGE: 'role_change'
});

export const ROLE_CHANGE_CATEGORY_VALUES = Object.freeze(Object.values(ROLE_CHANGE_CATEGORY));

export const AUDIT_CATEGORY = Object.freeze({
  ACCOUNT: 'account',
  CONFIGURATION: 'configuration'
});
