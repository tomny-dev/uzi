// npm still serves metadata for @assistant-ui/core 0.3.40 while its tarball
// 404s, so any fresh install resolving @assistant-ui/react's floating range
// fails upstream. Pin the newest mutually consistent pair whose tarballs all
// exist (react 0.15.39 declares core ^0.3.39). Generated consumer fixtures
// only; the published package keeps its declared ranges.
export const assistantUiPins = Object.freeze({
  "@assistant-ui/react": "0.15.39",
  "@assistant-ui/core": "0.3.39",
});