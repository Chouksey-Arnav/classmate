// transformers.js imports sharp for images at the top of its Node build. Classmate only uses it for speech, so the
// native image library (and its ~30 MB per platform) is replaced by this stub. Calling it is a bug, so it says so.
export default function sharp(): never {
  throw new Error('Image decoding is not bundled in the speech worker.');
}
