// Pinned speech model files (repo, revision, size, SHA-256). PURE MODULE: main downloads and checks against these
// (voiceModel.ts, wakeModel.ts), and scripts/fetch-store-models.mts puts the same files into the Mac App Store bundle.

export type WhisperId = 'whisper-small.en' | 'whisper-base.en';
export type ModelFiles = { repo: string; revision: string; files: { path: string; size: number; sha256: string }[] };

const JSONS_BASE = [
  { path: 'preprocessor_config.json', size: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
  { path: 'tokenizer.json', size: 2405679, sha256: '5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0' },
  { path: 'tokenizer_config.json', size: 282662, sha256: '93879c3dccdd4b976f709acd85b44778873f30c275e67026f30ca1e4c975230c' },
];

export const WHISPER_MODELS: Record<WhisperId, ModelFiles> = {
  'whisper-small.en': {
    repo: 'onnx-community/whisper-small.en',
    revision: '482fb8ba081b6e906f92efe103622316b2a0cc69',
    files: [
      { path: 'config.json', size: 2203, sha256: '8825c4174cb86f94d9fa67614942f8aa17bfbbdf2fae5426d4adfd0bc5893c43' },
      { path: 'generation_config.json', size: 1956, sha256: '5490747ca976d6b3765280a0697d66489020c2afa6e754244d9cd093e1639331' },
      ...JSONS_BASE,
      { path: 'onnx/encoder_model_quantized.onnx', size: 92326170, sha256: 'dae677b93ca77f911d858238e277026fa8f95a94cb899ea443ec78ee62726edf' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', size: 156750076, sha256: '29132c41903c252d0f2b9e59ee1e7d75f7d0b64d37f3e36d1ecc4a1a1af62953' },
    ],
  },
  'whisper-base.en': {
    repo: 'onnx-community/whisper-base.en',
    revision: '51eefc0af78b103839eda9e7e4f4186acc6517fe',
    files: [
      { path: 'config.json', size: 2197, sha256: 'c8a0de5ed8a083565a4319db29d0c210fda35b4d6076c2d711cae53ae00f3cb1' },
      { path: 'generation_config.json', size: 1556, sha256: '3479b1f44a07e41db799e22599222fee5816738036def94a39841cb9cdbb4120' },
      ...JSONS_BASE,
      { path: 'onnx/encoder_model_quantized.onnx', size: 23201320, sha256: '6e8001198c490bbae018c0044f630c2915efb826bad957006ce36152d0ab2a10' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', size: 53692803, sha256: 'dd4761a3f7add26afda3512abff4706920404c2517e85a9f2ff090b0c0987909' },
    ],
  },
};

// "Hey Classmate": Vosk small English (~40 MB, Apache-2.0). It comes from a third party's GitHub Pages, so a swapped
// file must fail, not load.
export const VOSK = {
  url: 'https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-us-0.15.tar.gz',
  file: 'vosk-model-small-en-us-0.15.tar.gz',
  sha256: 'f0b24bb92a48ca575b6a96500d6b543f0f079c573dfe85bbe16001fc0404e1d8',
} as const;
