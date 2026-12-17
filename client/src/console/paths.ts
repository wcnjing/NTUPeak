export const consolePaths = {
  scanner: '/console/scanner',
  diagnostics: '/console/diagnostics',
  queue: '/console/queue',
  review: (id: string) => `/console/queue/${encodeURIComponent(id)}`,
  applications: '/console/applications',
  detail: (id: string) => `/console/applications/${encodeURIComponent(id)}`,
};
