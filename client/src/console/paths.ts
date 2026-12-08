export const consolePaths = {
  scanner: '/console/scanner',
  diagnostics: '/console/diagnostics',
  queue: '/console/queue',
  applications: '/console/applications',
  detail: (id: string) => `/console/applications/${encodeURIComponent(id)}`,
};
