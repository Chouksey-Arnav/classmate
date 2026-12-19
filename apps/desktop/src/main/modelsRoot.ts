// Where speech models live. Direct download: userData/models (downloaded on first use, pinned SHA-256). Mac App Store
// copy: Contents/Resources/models inside the app, read-only, built in by scripts/fetch-store-models.mts, and never
// downloaded (shared/storeModels.ts says why). Same layout in both, so every reader just joins onto this root.
import { app } from 'electron';
import { join } from 'node:path';
import { can } from './distribution.ts';

export const storeModelsOnly = () => !can('modelDownload');
export const modelsRoot = () => (storeModelsOnly() ? join(process.resourcesPath, 'models') : join(app.getPath('userData'), 'models'));
