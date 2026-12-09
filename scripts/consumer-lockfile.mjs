import assert from "node:assert/strict";

export function assertStandaloneLockfile(lock, released) {
  assert.doesNotMatch(lock, /(?:workspace:|link:)/);
  // A protocol begins at a word boundary; pnpm's excludeLinksFromLockfile
  // setting is not a file dependency. Candidate tarballs are allowed only
  // in candidate mode.
  if (released) assert.doesNotMatch(lock, /(?:\bfile:|candidate-packages)/);
}
