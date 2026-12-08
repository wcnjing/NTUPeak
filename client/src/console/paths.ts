export const consolePaths = {
  queue: '/console/queue',
  applications: '/console/applications',
  detail: (id: string) => `/console/applications/${encodeURIComponent(id)}`,
};
