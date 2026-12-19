// The only bridge between Classmate's pages and the main process. Pages get invoke/on for a fixed channel list.
import { contextBridge, ipcRenderer } from 'electron';

const INVOKE = new Set([
  'state:get', 'settings:set', 'secret:has', 'secret:set', 'secret:storage', 'gemini:models',
  'chat:start', 'chat:cancel', 'screen:capture', 'browser:tab', 'open:target', 'open:url', 'open:external',
  'notes:add', 'notes:update', 'notes:remove', 'tasks:add', 'tasks:toggle', 'tasks:snooze', 'tasks:remove',
  'links:add', 'links:paste', 'school:save', 'auto:setup', 'links:remove', 'memory:add', 'memory:remove',
  'vault:add', 'vault:update', 'vault:remove', 'vault:copyUsername',
  'agent:start', 'hands:quick', 'agent:stop', 'agent:pause', 'agent:resume', 'agent:answer', 'agent:tell', 'agent:confirm', 'agent:login', 'briefing:write',
  'pomodoro:start', 'pomodoro:stop', 'inbox:read', 'inbox:clear', 'inbox:answer',
  'window:open', 'window:pin', 'window:hide', 'presence:size', 'presence:focus', 'presence:passThrough', 'presence:grab',
  'permissions:status', 'permissions:request', 'wake:status', 'wake:download', 'platform', 'ears:event', 'ears:command', 'tasks:addAndShow',
  'voice:transcribe', 'presence:escape', 'agents:stopAll',
  'account:configured', 'account:start', 'account:verify', 'account:signup', 'account:signout', 'account:refresh', 'account:profile', 'account:devices', 'account:revoke', 'account:delete', 'account:export',
  'voice:warm',
  'cvoice:status', 'cvoice:answer', 'cvoice:set', 'cvoice:download', 'cvoice:use', 'cvoice:remove', 'cvoice:dictate', 'cvoice:forget',
  'shortcut:set', 'shortcut:reset', 'shortcuts:pause', 'shortcuts:status',
  'chat:warm', 'tasks:show',
  'tts:fish', 'calendar:status', 'calendar:connect', 'calendar:disconnect', 'calendar:client', 'calendar:events', 'calendar:add', 'classroom:connect', 'classroom:sync', 'gmail:connect', 'gmail:sync', 'gmail:off', 'memory:edit', 'memory:forgetAll', 'routines:save', 'routines:remove', 'routines:run',
  'quiz:create', 'quiz:retry', 'quiz:answer', 'quiz:reset', 'quiz:open', 'quiz:close', 'quiz:save', 'links:school', 'tasks:pushToday', 'tasks:sync',
  'camera:result', 'open:search', 'notes:pin', 'pomodoro:float', 'pomodoro:pause', 'permissions:missing', 'permissions:screenRestart', 'permissions:requestAll', 'permissions:reset', 'permissions:testPage', 'permissions:revokeControl', 'voice:status', 'voice:timing', 'copy:get', 'copy:copy', 'copy:close', 'voice:download', 'app:relaunch', 'update:get', 'update:check', 'update:install', 'update:now', 'app:distribution',
]);
const EVENTS = new Set([
  'state', 'chat:delta', 'chat:done', 'chat:visualFix', 'chat:visualAdd', 'chat:error', 'cue', 'speak', 'stop', 'presence:show', 'presence:toggle',
  'app:tab', 'tasks:blur', 'tasks:highlight', 'wake:progress', 'ears', 'ears:command', 'camera:request', 'presence:hands', 'presence:orb', 'presence:esc', 'update:state', 'voice:progress', 'cvoice:progress', 'presence:flash', 'copy:text', 'presence:inset',
]);

contextBridge.exposeInMainWorld('classmate', {
  invoke: (channel: string, payload?: unknown) => {
    if (!INVOKE.has(channel)) return Promise.reject(new Error(`Blocked channel ${channel}`));
    return ipcRenderer.invoke(channel, payload);
  },
  on: (channel: string, fn: (payload: unknown) => void) => {
    if (!EVENTS.has(channel)) throw new Error(`Blocked event ${channel}`);
    const listener = (_e: unknown, p: unknown) => fn(p);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
