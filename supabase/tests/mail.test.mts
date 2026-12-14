// The SMTP mailer with a fake transport: config from secrets, implicit TLS on 465, no email address in logs.
// Run: node --experimental-strip-types supabase/tests/mail.test.mts
import assert from 'node:assert/strict';
import { smtpConfig, smtpMailer } from '../functions/api/mail.ts';

const env = (o: Record<string, string>) => (k: string) => o[k];
assert.equal(smtpConfig(env({})), null);
assert.equal(smtpConfig(env({ SMTP_USER: 'a@b.co' })), null);
const cfg = smtpConfig(env({ SMTP_USER: ' classmate.codes@gmail.com ', SMTP_PASS: 'abcd efgh ijkl mnop' }))!;
assert.deepEqual(cfg, { host: 'smtp.gmail.com', port: 465, user: 'classmate.codes@gmail.com', pass: 'abcdefghijklmnop', fromName: 'Classmate' });
assert.equal(smtpConfig(env({ SMTP_USER: 'a@b.co', SMTP_PASS: 'x', SMTP_PORT: 'nope', SMTP_FROM_NAME: 'Evil"\r\nBcc: x' }))!.port, 465);
assert.equal(smtpConfig(env({ SMTP_USER: 'a@b.co', SMTP_PASS: 'x', SMTP_FROM_NAME: 'Evil"\r\nBcc: x' }))!.fromName, 'EvilBcc: x');

const sent: Record<string, unknown>[] = [];
const made: Record<string, unknown>[] = [];
const ok = smtpMailer(cfg, (o) => (made.push(o), { sendMail: async (m) => (sent.push(m), { accepted: [m.to] }) }));
assert.equal(ok.configured, true);
assert.equal(await ok.send('kid@school.org', { subject: 'Your code', text: '123456', html: '<b>123456</b>' }), true);
assert.equal(made[0].secure, true);
assert.equal(made[0].port, 465);
assert.deepEqual(sent[0].from, { name: 'Classmate', address: 'classmate.codes@gmail.com' });
assert.equal(sent[0].to, 'kid@school.org');
await ok.send('b@x.org', { subject: 's', text: 't', html: 'h' });
assert.equal(made.length, 1); // one transport, reused

const logs: string[] = [];
let tries = 0;
const bad = smtpMailer(cfg, () => ({ sendMail: async () => { tries++; throw new Error('Invalid login for kid@school.org: 535'); } }), (m) => logs.push(m));
assert.equal(await bad.send('kid@school.org', { subject: 's', text: 't', html: 'h' }), false);
assert.ok(logs[0].includes('<email>') && !logs[0].includes('kid@school.org'), logs[0]);
await bad.send('kid@school.org', { subject: 's', text: 't', html: 'h' });
assert.equal(tries, 2);

const off = smtpMailer(null, () => { throw new Error('never'); });
assert.equal(off.configured, false);
assert.equal(await off.send('a@b.co', { subject: 's', text: 't', html: 'h' }), false);
console.log('mail ok');
