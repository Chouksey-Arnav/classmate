// One-off: how JXA's bridge hands back AX values on a real Mac, so main/hands/page.ts uses the way that works.
// Run by .github/workflows/desktop-hands.yml; prints one line per variant. Not part of the app.
import { execFile } from 'node:child_process';
const head = `ObjC.import('AppKit'); ObjC.import('ApplicationServices');
function appPid(want) { var l = $.NSWorkspace.sharedWorkspace.runningApplications; for (var i = 0; i < l.count; i++) { var a = l.objectAtIndex(i); if (ObjC.unwrap(a.localizedName) === want) return a.processIdentifier; } return 0; }
`;
const V: Record<string, string> = {
  v1_id_star: `ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['id', 'id', 'id*']]);
  ObjC.bindFunction('AXUIElementCreateApplication', ['id', ['int']]);
  var ax = $.AXUIElementCreateApplication(pid);
  var r = Ref(); var e = $.AXUIElementCopyAttributeValue(ax, 'AXFocusedWindow', r); var win = r[0];
  var r2 = Ref(); var e2 = $.AXUIElementCopyAttributeValue(win, 'AXRole', r2);
  var r3 = Ref(); var e3 = $.AXUIElementCopyAttributeValue(win, 'AXChildren', r3);
  var kids = r3[0]; var n = kids.count; var k0 = kids.objectAtIndex(0);
  var r4 = Ref(); var e4 = $.AXUIElementCopyAttributeValue(k0, 'AXRole', r4);
  return [e, typeof win, e2, ObjC.unwrap(r2[0]), e3, n, e4, ObjC.unwrap(r4[0])].join(' | ');`,
  v2_ref_typed: `ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['id', 'id', 'id*']]);
  ObjC.bindFunction('AXUIElementCreateApplication', ['id', ['int']]);
  var ax = $.AXUIElementCreateApplication(pid);
  var r = Ref('id*'); var e = $.AXUIElementCopyAttributeValue(ax, 'AXFocusedWindow', r); var win = r[0];
  var r2 = Ref('id*'); var e2 = $.AXUIElementCopyAttributeValue(win, 'AXRole', r2);
  return [e, typeof win, e2, ObjC.unwrap(r2[0])].join(' | ');`,
  v3_void: `ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['void *', 'id', 'void **']]);
  var ax = $.AXUIElementCreateApplication(pid);
  var r = Ref(); var e = $.AXUIElementCopyAttributeValue(ax, 'AXFocusedWindow', r); var win = r[0];
  var r2 = Ref(); var e2 = $.AXUIElementCopyAttributeValue(win, 'AXRole', r2);
  return [e, typeof win, e2, ObjC.unwrap(ObjC.castRefToObject(r2[0]))].join(' | ');`,
  v4_id_star_cfstr: `ObjC.bindFunction('AXUIElementCopyAttributeValue', ['int', ['id', 'id', 'id*']]);
  ObjC.bindFunction('AXUIElementCreateApplication', ['id', ['int']]);
  ObjC.bindFunction('AXUIElementPerformAction', ['int', ['id', 'id']]);
  ObjC.bindFunction('AXUIElementSetAttributeValue', ['int', ['id', 'id', 'id']]);
  var ax = $.AXUIElementCreateApplication(pid);
  var s = $.AXUIElementSetAttributeValue(ax, 'AXManualAccessibility', $.NSNumber.numberWithBool(true));
  var r = Ref(); var e = $.AXUIElementCopyAttributeValue(ax, 'AXFocusedWindow', r); var win = r[0];
  var r2 = Ref(); $.AXUIElementCopyAttributeValue(win, 'AXTitle', r2);
  var r5 = Ref(); var e5 = $.AXUIElementCopyAttributeValue(win, 'AXPosition', r5);
  return [s, e, ObjC.unwrap(r2[0]), e5, typeof r5[0]].join(' | ');`,
};
for (const [name, body] of Object.entries(V)) {
  const src = `${head}function run(argv) { var pid = appPid(argv[0]); try { ${body} } catch (err) { return 'THREW ' + err; } }`;
  await new Promise((resolve) => execFile('osascript', ['-l', 'JavaScript', '-e', src, 'Safari'], { timeout: 15_000 }, (err, out, errOut) => {
    const e = err as (Error & { code?: number; signal?: string }) | null;
    console.log(`diag ${name}: ${String(out).trim()} ${String(errOut).trim().slice(0, 300)} ${e ? `exit=${e.code} signal=${e.signal}` : ''}`);
    resolve(null);
  }));
}
