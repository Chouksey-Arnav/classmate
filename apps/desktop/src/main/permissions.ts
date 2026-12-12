// Camera, microphone, screen and accessibility. macOS asks per permission; Windows asks for camera/mic in Settings
// → Privacy; Linux doesn't ask. Each one is explained in Settings → Permissions before the OS prompt appears.
import { shell, systemPreferences } from 'electron';

export type PermissionKind = 'microphone' | 'camera' | 'screen' | 'accessibility';
export type PermissionStatus = 'granted' | 'denied' | 'not-determined' | 'restricted' | 'unknown';

export function permissionStatus(): Record<PermissionKind, PermissionStatus> {
  if (process.platform === 'darwin') {
    return {
      microphone: systemPreferences.getMediaAccessStatus('microphone') as PermissionStatus,
      camera: systemPreferences.getMediaAccessStatus('camera') as PermissionStatus,
      screen: systemPreferences.getMediaAccessStatus('screen') as PermissionStatus,
      accessibility: systemPreferences.isTrustedAccessibilityClient(false) ? 'granted' : 'denied',
    };
  }
  if (process.platform === 'win32') {
    return {
      microphone: systemPreferences.getMediaAccessStatus('microphone') as PermissionStatus,
      camera: systemPreferences.getMediaAccessStatus('camera') as PermissionStatus,
      screen: 'granted',
      accessibility: 'granted',
    };
  }
  return { microphone: 'granted', camera: 'granted', screen: 'granted', accessibility: 'granted' };
}

export async function requestPermission(kind: PermissionKind): Promise<PermissionStatus> {
  if (process.platform === 'darwin') {
    if (kind === 'microphone' || kind === 'camera') return (await systemPreferences.askForMediaAccess(kind)) ? 'granted' : 'denied';
    if (kind === 'accessibility') {
      systemPreferences.isTrustedAccessibilityClient(true); // shows the system prompt with a button to Settings
      return permissionStatus().accessibility;
    }
    if (kind === 'screen') {
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
      return permissionStatus().screen;
    }
  }
  if (process.platform === 'win32' && (kind === 'microphone' || kind === 'camera')) {
    await shell.openExternal(kind === 'camera' ? 'ms-settings:privacy-webcam' : 'ms-settings:privacy-microphone');
  }
  return permissionStatus()[kind];
}
