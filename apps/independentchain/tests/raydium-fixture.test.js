const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./raydium-cpmm-sol-usdc-fixture.json');

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function encodeBase58(bytes) {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) + BigInt(byte);

  let encoded = '';
  while (value > 0n) {
    const remainder = Number(value % 58n);
    encoded = ALPHABET[remainder] + encoded;
    value /= 58n;
  }

  let leadingZeroes = 0;
  while (leadingZeroes < bytes.length && bytes[leadingZeroes] === 0) leadingZeroes += 1;
  return '1'.repeat(leadingZeroes) + encoded;
}

function publicKeyAt(data, offset) {
  return encodeBase58(data.subarray(offset, offset + 32));
}

function u64At(data, offset) {
  return data.readBigUInt64LE(offset);
}

const data = Buffer.from(fixture.raw_account_data_base64, 'base64');
const expected = fixture.expected;

test('verified Raydium CPMM PoolState fixture matches the official account layout', () => {
  assert.equal(data.length, expected.account_size);
  assert.equal(data.subarray(0, 8).toString('hex'), expected.discriminator_hex);

  assert.equal(publicKeyAt(data, 168), expected.mint0);
  assert.equal(publicKeyAt(data, 200), expected.mint1);
  assert.equal(publicKeyAt(data, 72), expected.vault0);
  assert.equal(publicKeyAt(data, 104), expected.vault1);
  assert.equal(publicKeyAt(data, 232), expected.token_program0);
  assert.equal(publicKeyAt(data, 264), expected.token_program1);

  assert.equal(data[331], expected.decimals0);
  assert.equal(data[332], expected.decimals1);
  assert.equal(data[329], expected.status);
  assert.equal(Number(u64At(data, 373)), expected.open_time_unix);

  assert.equal(Number(u64At(data, 341)), expected.protocol_fee0);
  assert.equal(Number(u64At(data, 349)), expected.protocol_fee1);
  assert.equal(Number(u64At(data, 357)), expected.fund_fee0);
  assert.equal(Number(u64At(data, 365)), expected.fund_fee1);
  assert.equal(Number(u64At(data, 397)), expected.creator_fee0);
  assert.equal(Number(u64At(data, 405)), expected.creator_fee1);

  assert.equal(data[329] & 4, 0, 'fixture must not have the Raydium disable-swap bit set');
  assert.equal(
    new Date(expected.open_time_unix * 1000).toISOString(),
    '2026-05-13T00:54:50.000Z'
  );
});

test('Base58 preserves significant trailing ones after leading zero bytes', () => {
  assert.equal(encodeBase58(Buffer.from([0x00, 0x3a])), '121');
  assert.equal(encodeBase58(Buffer.from([0x00, 0x01])), '12');
  assert.equal(encodeBase58(Buffer.alloc(32)), '1'.repeat(32));
});

test('fixture metadata identifies a public WSOL/USDC Raydium pool snapshot', () => {
  assert.equal(fixture.pool_address, 'fAjTnZ9QqJkUmrr8cXutkYhpVge2qqtSZNt9qKn7YC2');
  assert.equal(fixture.program_id, 'CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C');
  assert.equal(fixture.snapshot_slot, 479240841);
  assert.equal(fixture.discovery_slot, 479240839);
  assert.ok(fixture.snapshot_slot >= fixture.discovery_slot);
});
