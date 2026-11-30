export const AUDIT_ACTION = Object.freeze({
  AUTH_REGISTER: 'auth.register',
  AUTH_LOGIN: 'auth.login',
  AUTH_PASSWORD_CHANGE: 'auth.password_change',
  PROFILE_UPDATE: 'users.profile_update',
  USER_STATUS_CHANGE: 'users.status_change',
  USER_ROLE_CHANGE: 'users.role_change',
  PROJECT_CREATE: 'projects.create',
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
