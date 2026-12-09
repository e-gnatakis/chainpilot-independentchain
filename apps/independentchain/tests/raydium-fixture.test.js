const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fixture = require('./raydium-cpmm-sol-usdc-fixture.json');

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const PROGRAM_DERIVED_ADDRESS_MARKER = Buffer.from('ProgramDerivedAddress');
const FIELD_P = (1n << 255n) - 19n;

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

function decodeBase58(value) {
  let integer = 0n;
  for (const character of value) {
    const digit = ALPHABET.indexOf(character);
    if (digit < 0) throw new Error('Invalid Base58 character');
    integer = integer * 58n + BigInt(digit);
  }

  const bytes = [];
  while (integer > 0n) {
    bytes.push(Number(integer & 0xffn));
    integer >>= 8n;
  }
  bytes.reverse();

  let leadingZeroes = 0;
  while (leadingZeroes < value.length && value[leadingZeroes] === '1') leadingZeroes += 1;
  return Buffer.concat([Buffer.alloc(leadingZeroes), Buffer.from(bytes)]);
}

function mod(value, modulus) {
  return ((value % modulus) + modulus) % modulus;
}

function modPow(base, exponent, modulus) {
  let result = 1n;
  let factor = mod(base, modulus);
  let power = exponent;
  while (power > 0n) {
    if (power & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
    power >>= 1n;
  }
  return result;
}

function isEd25519Point(compressedPoint) {
  if (compressedPoint.length !== 32) return false;
  const encoded = Buffer.from(compressedPoint);
  encoded[31] &= 0x7f;
  const y = BigInt('0x' + Buffer.from(encoded).reverse().toString('hex'));
  if (y >= FIELD_P) return false;

  const d = mod(-121665n * modPow(121666n, FIELD_P - 2n, FIELD_P), FIELD_P);
  const ySquared = (y * y) % FIELD_P;
  const numerator = mod(ySquared - 1n, FIELD_P);
  const denominator = mod(d * ySquared + 1n, FIELD_P);
  if (denominator === 0n) return false;

  const xSquared = (numerator * modPow(denominator, FIELD_P - 2n, FIELD_P)) % FIELD_P;
  const legendre = modPow(xSquared, (FIELD_P - 1n) / 2n, FIELD_P);
  return legendre === 0n || legendre === 1n;
}

function findProgramAddress(seeds, programId) {
  const programBytes = decodeBase58(programId);
  for (let bump = 255; bump >= 0; bump -= 1) {
    const digest = createHash('sha256')
      .update(Buffer.concat([
        ...seeds,
        Buffer.from([bump]),
        programBytes,
        PROGRAM_DERIVED_ADDRESS_MARKER,
      ]))
      .digest();
    if (!isEd25519Point(digest)) return { address: encodeBase58(digest), bump };
  }
  throw new Error('No viable program-derived address bump');
}

function publicKeyAt(data, offset) {
  return encodeBase58(data.subarray(offset, offset + 32));
}

function u64At(data, offset) {
  return data.readBigUInt64LE(offset);
}

const expected = fixture.expected;
const poolData = Buffer.from(fixture.pool_data_base64, 'base64');
const vault0Data = Buffer.from(fixture.vault0_data_base64, 'base64');
const vault1Data = Buffer.from(fixture.vault1_data_base64, 'base64');

test('verified finalized mainnet snapshot matches Raydium PoolState and vault layouts', () => {
  assert.equal(poolData.length, expected.account_size);
  assert.equal(vault0Data.length, expected.vault_account_size);
  assert.equal(vault1Data.length, expected.vault_account_size);
  assert.equal(poolData.subarray(0, 8).toString('hex'), expected.discriminator_hex);

  assert.equal(fixture.pool_account_owner, fixture.program_id);
  assert.equal(fixture.vault_account_owner, expected.token_program0);
  assert.equal(fixture.snapshot_slot, 479248276);

  assert.equal(publicKeyAt(poolData, 168), expected.mint0);
  assert.equal(publicKeyAt(poolData, 200), expected.mint1);
  assert.equal(publicKeyAt(poolData, 72), expected.vault0);
  assert.equal(publicKeyAt(poolData, 104), expected.vault1);
  assert.equal(publicKeyAt(poolData, 232), expected.token_program0);
  assert.equal(publicKeyAt(poolData, 264), expected.token_program1);

  assert.equal(publicKeyAt(vault0Data, 0), expected.mint0);
  assert.equal(publicKeyAt(vault1Data, 0), expected.mint1);
  assert.equal(publicKeyAt(vault0Data, 32), expected.authority);
  assert.equal(publicKeyAt(vault1Data, 32), expected.authority);
  assert.equal(vault0Data[108], expected.vault0_account_state);
  assert.equal(vault1Data[108], expected.vault1_account_state);

  assert.equal(poolData[328], expected.authority_bump);
  assert.equal(poolData[329], expected.status);
  assert.equal(poolData[331], expected.decimals0);
  assert.equal(poolData[332], expected.decimals1);
  assert.equal(Number(u64At(poolData, 373)), expected.open_time_unix);

  assert.equal(Number(u64At(poolData, 341)), expected.protocol_fee0);
  assert.equal(Number(u64At(poolData, 349)), expected.protocol_fee1);
  assert.equal(Number(u64At(poolData, 357)), expected.fund_fee0);
  assert.equal(Number(u64At(poolData, 365)), expected.fund_fee1);
  assert.equal(Number(u64At(poolData, 397)), expected.creator_fee0);
  assert.equal(Number(u64At(poolData, 405)), expected.creator_fee1);

  assert.equal(Number(u64At(vault0Data, 64)), expected.vault0_amount);
  assert.equal(Number(u64At(vault1Data, 64)), expected.vault1_amount);
  assert.equal(poolData[329] & 4, 0, 'fixture must not have the Raydium disable-swap bit set');
  assert.equal(new Date(expected.open_time_unix * 1000).toISOString(), '2026-05-13T00:54:50.000Z');
});

test('Raydium global vault authority matches the official PDA seed, program ID and bump', () => {
  const derived = findProgramAddress(
    [Buffer.from(expected.authority_seed)],
    fixture.program_id
  );
  assert.equal(derived.address, expected.authority);
  assert.equal(derived.bump, expected.authority_bump);
});

test('reserve calculation subtracts all accrued Raydium fees before deriving spot price', () => {
  const fee0 = BigInt(expected.protocol_fee0 + expected.fund_fee0 + expected.creator_fee0);
  const fee1 = BigInt(expected.protocol_fee1 + expected.fund_fee1 + expected.creator_fee1);
  const net0 = u64At(vault0Data, 64) - fee0;
  const net1 = u64At(vault1Data, 64) - fee1;

  assert.equal(Number(net0), expected.net_vault0);
  assert.equal(Number(net1), expected.net_vault1);

  const price = Number(net1) * 1000 / Number(net0);
  assert.ok(Math.abs(price - expected.spot_price_usdc_per_sol) < 1e-12);
});

test('Base58 preserves significant trailing ones after leading zero bytes', () => {
  assert.equal(encodeBase58(Buffer.from([0x00, 0x3a])), '121');
  assert.equal(encodeBase58(Buffer.from([0x00, 0x01])), '12');
  assert.equal(encodeBase58(Buffer.alloc(32)), '1'.repeat(32));
});
