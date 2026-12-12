import assert from 'node:assert/strict';
import test from 'node:test';
import { bufferToHex, formatCHeader, parsePpsText } from '../services/ppsText.ts';

test('short payloads retain their byte count and are padded at the end', () => {
  const parsed = parsePpsText(' 12ab  0X1, 0x02，03:04;\n05\t06 ');
  assert.ok(parsed.ok);
  assert.equal(parsed.byteCount, 8);
  const expected = new Uint8Array(128);
  expected.set([0x12, 0xab, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(parsed.buffer, expected);
});

test('oversized payloads retain the first 128 bytes and validate the remainder', () => {
  const hex = '12' + '00'.repeat(126) + 'FEAB CD';
  const parsed = parsePpsText(hex);
  assert.ok(parsed.ok);
  assert.equal(parsed.byteCount, 130);
  assert.equal(parsed.buffer.length, 128);
  assert.equal(parsed.buffer[0], 0x12);
  assert.equal(parsed.buffer[127], 0xfe);
  assert.deepEqual(parsePpsText(hex + ' ZZ'), { ok: false, error: 'invalid' });
});

test('C declarations, array sizes and comments contribute no data', () => {
  const parsed = parsePpsText(`/* DSC 1.2 { 0xFF } */
    const unsigned char pps[128] = {
      0x12, 0Xf, // 0xDE 00
      0xaB /* FF */, 0x00,
    };`);
  assert.ok(parsed.ok);
  assert.equal(parsed.byteCount, 4);
  assert.equal(bufferToHex(parsed.buffer.subarray(0, 4)), '12 0F AB 00');
  assert.deepEqual(parsePpsText('{ 12, 0X0F, AB, 00 }'), parsed);
});

test('empty, malformed and incomplete inputs are distinguished', () => {
  for (const text of ['', '   ', '{ }', '/* 0x10 */']) {
    assert.deepEqual(parsePpsText(text), { ok: false, error: 'empty' });
  }
  for (const text of ['0X', '12 zz 80', '12 3G', '0x00 /*', '{12', '{12} junk', '{12}; {34}']) {
    assert.deepEqual(parsePpsText(text), { ok: false, error: 'invalid' });
  }
  for (const text of ['123', '1 2', '0x123', '12 3', '12 3 4F']) {
    assert.deepEqual(parsePpsText(text), { ok: false, error: 'odd' });
  }
});

test('exported text and guarded C headers round-trip all 128 bytes', () => {
  const buffer = Uint8Array.from({ length: 128 }, (_, i) => i * 2 + 1);
  const header = formatCHeader(buffer);
  assert.match(header, /#ifndef DSC_PPS_CONFIG_H\n#define DSC_PPS_CONFIG_H/);
  assert.match(header, /#include <stdint\.h>/);
  assert.match(header, /static const uint8_t dsc_pps_payload\[128\] = \{/);
  const rows = header.split('\n').filter(line => line.includes('0x'));
  assert.equal(rows.length, 8);
  for (const row of rows) assert.equal(row.match(/0x[\dA-F]{2}/g)?.length, 16);
  for (const text of [header, bufferToHex(buffer)]) {
    assert.deepEqual(parsePpsText(text), { ok: true, buffer, byteCount: 128 });
  }
});
