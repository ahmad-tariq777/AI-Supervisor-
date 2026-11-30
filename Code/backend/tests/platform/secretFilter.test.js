import '../helpers/env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSecretFilter, REDACTED } from '../../src/modules/aiGateway/secretFilter.js';

const filter = createSecretFilter({ knownSecrets: ['known-secret-value-1234'] });
const clean = (value) => filter.filter(value).value;

test('GitHub, cloud and API tokens inside text are removed', () => {
  const github = `ghp_${'a1B2'.repeat(9)}`;
  const finePat = `github_pat_${'Ab1_'.repeat(10)}`;
  const aws = `AKIA${'Q7'.repeat(8)}`;
  const openai = `sk-${'x9Y8'.repeat(8)}`;
  const text = `use ${github} then ${finePat} and ${aws} plus ${openai}`;
  const output = filter.redactText(text);
  for (const secret of [github, finePat, aws, openai]) assert.equal(output.includes(secret), false);
  assert.equal(output.includes(REDACTED), true);
});

test('JWTs and bearer headers are removed', () => {
  const jwt = `eyJ${'a'.repeat(12)}.eyJ${'b'.repeat(12)}.${'c'.repeat(12)}`;
  const output = filter.redactText(`Authorization: Bearer ${jwt} and again ${jwt}`);
  assert.equal(output.includes(jwt), false);
});

test('private key blocks are removed', () => {
  const block = '-----BEGIN RSA PRIVATE KEY-----\nMIIEabc\ndef\n-----END RSA PRIVATE KEY-----';
  const output = filter.redactText(`before\n${block}\nafter`);
  assert.equal(output.includes('MIIEabc'), false);
  assert.match(output, /before/);
  assert.match(output, /after/);
});

test('passwords inside connection strings are removed but the host stays', () => {
  const output = filter.redactText('mongodb+srv://admin:hunter2pass@cluster0.example.net/app');
  assert.equal(output.includes('hunter2pass'), false);
  assert.equal(output.includes('admin'), false);
  assert.match(output, /cluster0\.example\.net/);
});

test('key and value assignments are removed in common formats', () => {
  const cases = [
    ['password = "correct horse battery"', 'correct horse battery'],
    ['DB_PASSWORD=s3cr3tvalue', 's3cr3tvalue'],
    ['"api_key": "abc123def456"', 'abc123def456'],
    ["client_secret: 'zzz-secret-zzz'", 'zzz-secret-zzz'],
    ['JWT_SECRET=0123456789abcdef', '0123456789abcdef']
  ];
  for (const [input, secret] of cases) {
    assert.equal(filter.redactText(input).includes(secret), false, input);
  }
});

test('configured secrets are removed wherever they appear', () => {
  const output = filter.redactText('the value known-secret-value-1234 leaked twice known-secret-value-1234');
  assert.equal(output.includes('known-secret-value-1234'), false);
});

test('ordinary project text and commit hashes are left alone', () => {
  const sha = 'a'.repeat(40);
  const text = `Author: Jane Doe\ntokenizer = Tokenizer()\ncommit ${sha}\nPassengers can book a seat`;
  assert.equal(filter.redactText(text), text);
});

test('sensitive object keys are redacted at any depth', () => {
  const output = clean({
    profile: { domain: 'health', passwordHash: 'abc', nested: { accessToken: 'tok', apiKey: 'k' } },
    list: [{ authorization: 'Bearer x' }]
  });
  assert.equal(output.profile.domain, 'health');
  assert.equal(output.profile.passwordHash, REDACTED);
  assert.equal(output.profile.nested.accessToken, REDACTED);
  assert.equal(output.profile.nested.apiKey, REDACTED);
  assert.equal(output.list[0].authorization, REDACTED);
});

test('numbers and booleans under token-like keys are kept', () => {
  const output = clean({ maxTokens: 512, tokenValid: true });
  assert.deepEqual(output, { maxTokens: 512, tokenValid: true });
});

test('unsafe keys are dropped and the input is not changed', () => {
  const input = JSON.parse('{"ok":1,"__proto__":{"x":1},"$where":"1","a.b":2,"child":{"$ne":1,"keep":true}}');
  const snapshot = structuredClone(input);
  const output = clean(input);
  assert.deepEqual(output, { ok: 1, child: { keep: true } });
  assert.deepEqual(input, snapshot);
});

test('dates become ISO strings and object ids become text', () => {
  const id = { toJSON: () => '64b7f0c2a1b2c3d4e5f60718' };
  const output = clean({ at: new Date('2026-01-02T03:04:05.000Z'), id });
  assert.equal(output.at, '2026-01-02T03:04:05.000Z');
  assert.equal(output.id, '64b7f0c2a1b2c3d4e5f60718');
});

test('redactions are counted and containsSecret reports them', () => {
  const { redactions } = filter.filter({ password: 'x', text: `ghp_${'a1B2'.repeat(9)}` });
  assert.equal(redactions, 2);
  assert.equal(filter.containsSecret({ note: 'nothing here' }), false);
  assert.equal(filter.containsSecret({ note: 'password=abc12345' }), true);
});

test('very deep structures are truncated instead of crashing', () => {
  let deep = { value: 'end' };
  for (let index = 0; index < 40; index += 1) deep = { next: deep };
  assert.doesNotThrow(() => clean(deep));
});
