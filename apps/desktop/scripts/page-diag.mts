// One-off: how JXA's bridge hands back AX values on a real Mac, so main/hands/page.ts uses the way that works.
// Run by .github/workflows/desktop-hands.yml; prints JSON. Not part of the app.
import { execFile } from 'node:child_process';
const DIAG = `
ObjC.import('AppKit'); ObjC.import('ApplicationServices'); ObjC.import('CoreFoundation');
function run(argv) {
  var want = argv[0] || '';
  var only = argv[1] || '';
  var res = {};
  function tryit(name, f) { if (only && name !== only && ['winErr','roleErr','kidsErr'].indexOf(name) < 0) return; try { var v = f(); res[name] = v === undefined ? 'undefined' : v; } catch (e) { res[name] = 'THREW ' + e; } }
  var ws = $.NSWorkspace.sharedWorkspace;
  var app = ws.frontmostApplication;
  if (want) { var l = ws.runningApplications; for (var i = 0; i < l.count; i++) { var a = l.objectAtIndex(i); if (ObjC.unwrap(a.localizedName) === want) app = a; } }
  res.app = ObjC.unwrap(app.localizedName);
  var ax = $.AXUIElementCreateApplication(app.processIdentifier);
  tryit('setManual', function () { return $.AXUIElementSetAttributeValue(ax, $('AXManualAccessibility'), $.kCFBooleanTrue); });
  tryit('setManualNum', function () { return $.AXUIElementSetAttributeValue(ax, $('AXManualAccessibility'), $.NSNumber.numberWithBool(true)); });
  var r = Ref();
  tryit('winErr', function () { return $.AXUIElementCopyAttributeValue(ax, $('AXFocusedWindow'), r); });
  var win = r[0];
  tryit('winType', function () { return typeof win + ' ' + String(win).slice(0, 60); });
  var rr = Ref();
  tryit('roleErr', function () { return $.AXUIElementCopyAttributeValue(win, $('AXRole'), rr); });
  tryit('roleErrStr', function () { var x = Ref(); return $.AXUIElementCopyAttributeValue(win, 'AXRole', x) + ' ' + (function(){ try { return ObjC.unwrap(ObjC.castRefToObject(x[0])); } catch (e) { return 'unwrapfail ' + e; } })(); });
  tryit('roleA_castUnwrap', function () { return ObjC.unwrap(ObjC.castRefToObject(rr[0])); });
  tryit('roleB_unwrap', function () { return ObjC.unwrap(rr[0]); });
  tryit('roleC_deep', function () { return ObjC.deepUnwrap(rr[0]); });
  tryit('roleD_castRef', function () { return ObjC.unwrap(ObjC.castRefToObject(rr)); });
  tryit('roleE_type', function () { return typeof rr[0] + ' ' + String(rr[0]).slice(0, 60); });
  var cr = Ref();
  tryit('kidsErr', function () { return $.AXUIElementCopyAttributeValue(win, $('AXChildren'), cr); });
  tryit('kidsCount_cast', function () { return ObjC.castRefToObject(cr[0]).count; });
  tryit('kidsCount_cf', function () { return $.CFArrayGetCount(cr[0]); });
  function roleOf(el) { var x = Ref(); var e = $.AXUIElementCopyAttributeValue(el, $('AXRole'), x); return e + ':' + (function(){ try { return ObjC.unwrap(ObjC.castRefToObject(x[0])); } catch (er) { return 'unwrapfail'; } })(); }
  tryit('kid_obj', function () { return roleOf(ObjC.castRefToObject(cr[0]).objectAtIndex(0)); });
  tryit('kid_objToRef', function () { return roleOf(ObjC.castObjectToRef(ObjC.castRefToObject(cr[0]).objectAtIndex(0))); });
  tryit('kid_cf', function () { return roleOf($.CFArrayGetValueAtIndex(cr[0], 0)); });
  tryit('kid_js', function () { var arr = ObjC.castRefToObject(cr[0]).js; return roleOf(arr[0]); });
  tryit('kidcount_attr', function () { var n = Ref(); var e = $.AXUIElementGetAttributeValueCount(win, $('AXChildren'), n); return e + ':' + n[0]; });
  tryit('kid_values', function () { var v = Ref(); var e = $.AXUIElementCopyAttributeValues(win, $('AXChildren'), 0, 1, v); return e + ' ' + roleOf(ObjC.castRefToObject(v[0]).objectAtIndex(0)); });
  return JSON.stringify(res);
}`;
const TESTS = ['setManual', 'setManualNum', 'winType', 'roleErrStr', 'roleA_castUnwrap', 'roleB_unwrap', 'roleC_deep', 'roleD_castRef', 'roleE_type', 'kidsCount_cast', 'kidsCount_cf', 'kid_obj', 'kid_objToRef', 'kid_cf', 'kid_js', 'kidcount_attr', 'kid_values'];
for (const app of ['Finder', 'Safari']) {
  for (const t of TESTS) {
    await new Promise((resolve) => execFile('osascript', ['-l', 'JavaScript', '-e', DIAG, app, t], { timeout: 15_000 }, (err, out, errOut) => {
      const e = err as (Error & { code?: number; signal?: string }) | null;
      console.log(`diag ${app} ${t}: ${String(out).trim()} ${String(errOut).trim().slice(0, 200)} ${e ? `exit=${e.code} signal=${e.signal}` : ''}`);
      resolve(null);
    }));
  }
}
