import assert from 'node:assert/strict';
import test from 'node:test';
import {
  changeMode, compareDscConfigs, decodePPSToDsc, encodeDscToPPS,
  fieldLimits, FIELD_TO_PPS_MAP, PPS_BYTE_TO_FIELDS,
} from '../services/dscService.ts';
import { createEmptyDscConfig } from '../types.ts';

test('DSC 1.1 reads a subarray and preserves unrelated bits on a single field edit', () => {
  const raw = new Uint8Array(134).subarray(6);
  raw.set([0x11, 0x5a, 0xcc, 0xa9, 0xf4, 0x80, 0x08, 0x70, 0x0f, 0x00]);
  raw.set([0xfe, 0x00], 16);
  raw.set([0xfa, 0xbc], 24);
  raw[88] = 0x03; // Reserved in 1.1, even when both native flags appear set.
  raw[127] = 0x42;
  const cfg = decodePPSToDsc(raw);
  assert.equal(cfg.pps_identifier, 0x5a);
  assert.equal(cfg.bits_per_component, 10);
  assert.equal(cfg.line_buf_depth, 9);
  assert.equal(cfg.pic_width, 3840);
  assert.equal(cfg.pic_height, 2160);
  assert.equal(cfg.initial_xmit_delay, 512);
  assert.equal(cfg.scale_decrement_interval, 0xabc);
  assert.equal(cfg.bits_per_pixel, 128);
  assert.equal(cfg.native_420, false);
  assert.equal(cfg.native_422, false);
  assert.equal(encodeDscToPPS(cfg)[1], 0x5a);
  assert.equal(encodeDscToPPS(cfg, 7)[1], 7);

  const expected = raw.slice();
  expected[4] = 0xe4; // Clear convert_rgb only, preserving the top two reserved bits.
  assert.deepEqual(encodeDscToPPS({ ...cfg, convert_rgb: false }, undefined, raw), expected);
  assert.equal(raw[4], 0xf4);
});

test('DSC 1.2 native 4:2:0 doubles logical BPP and masks the 5-bit second-line budget', () => {
  const cfg = {
    ...createEmptyDscConfig(), dsc_version_minor: 2, native_420: true, bits_per_pixel: 128.5,
    second_line_bpg_offset: 29, nsl_bpg_offset: 0x1234, second_line_offset_adj: 0x0506,
  };
  const raw = new Uint8Array(128);
  raw.set([0x12, 0, 0, 0x80, 0x01, 0x01]);
  raw.set([0x02, 0x1d, 0x12, 0x34, 0x05, 0x06], 88);
  assert.deepEqual(encodeDscToPPS(cfg), raw);
  raw[88] = 0xfe;
  raw[89] = 0xfd;
  assert.deepEqual(decodePPSToDsc(raw), cfg);
  assert.deepEqual(fieldLimits('bits_per_pixel', cfg), { max: 511.5, step: 0.5 });
  assert.deepEqual(fieldLimits('second_line_bpg_offset', cfg), { max: 31, step: 1 });
});

test('form mode changes keep native modes exclusive and clear the extension on downgrade', () => {
  const v11 = createEmptyDscConfig();
  assert.equal(changeMode(v11, 'native_420', true).native_420, false);
  assert.deepEqual(fieldLimits('bits_per_pixel', v11), { max: 1023, step: 1 });
  const v12 = changeMode(v11, 'dsc_version_minor', 2);
  const simple = changeMode(v12, 'simple_422', true);
  const native420 = changeMode(simple, 'native_420', true);
  assert.equal(native420.simple_422, false);
  const native422 = changeMode(native420, 'native_422', true);
  assert.equal(native422.native_420, false);
  assert.equal(changeMode(native422, 'simple_422', true).native_422, false);
  const raw = encodeDscToPPS(native422);
  assert.deepEqual([...raw.slice(4, 6)], [0x01, 0x00]);
  assert.equal(raw[88], 1);
  raw.fill(0xff, 89, 95);
  const downgraded = changeMode(decodePPSToDsc(raw), 'dsc_version_minor', 1);
  const updated = encodeDscToPPS(downgraded, undefined, raw);
  assert.deepEqual([...updated.slice(4, 6)], [0x00, 0x80]);
  assert.deepEqual([...updated.slice(88, 95)], [0, 0, 0, 0, 0, 0, 0xff]);
});

test('RC range QPs cross byte boundaries and BPG offsets use signed six-bit values', () => {
  const cfg = createEmptyDscConfig();
  cfg.rc_buf_thresh[13] = 0x7e;
  cfg.rc_range_params[0] = { range_min_qp: 3, range_max_qp: 10, range_bpg_offset: -32 };
  cfg.rc_range_params[1] = { range_min_qp: 16, range_max_qp: 31, range_bpg_offset: 31 };
  cfg.rc_range_params[14] = { range_min_qp: 31, range_max_qp: 31, range_bpg_offset: -1 };
  const raw = new Uint8Array(128);
  raw.set([0x11, 0, 0, 0x80, 0, 0x80]);
  raw.set([0x7e, 0x1a, 0xa0, 0x87, 0xdf], 57);
  raw.set([0xff, 0xff], 86);
  assert.deepEqual(encodeDscToPPS(cfg), raw);
  assert.deepEqual(decodePPSToDsc(raw), cfg);
});

test('comparison reports individual array entries that map back to their bytes', () => {
  const a = createEmptyDscConfig();
  const b = createEmptyDscConfig();
  b.pps_identifier = 1;
  b.rc_buf_thresh[13] = 1;
  b.rc_range_params[0].range_max_qp = 2;
  b.rc_range_params[14].range_bpg_offset = -2;
  const diffs = compareDscConfigs(a, b);
  assert.deepEqual(diffs, ['pps_identifier', 'rc_buf_thresh[13]', 'rc_range_params[0]', 'rc_range_params[14]']);
  assert.deepEqual(diffs.map(key => FIELD_TO_PPS_MAP[key]), [[1], [57], [58, 59], [86, 87]]);
  assert.deepEqual(PPS_BYTE_TO_FIELDS[87], ['rc_range_params[14]']);
  assert.deepEqual(PPS_BYTE_TO_FIELDS[5], ['bits_per_pixel']);
  assert.deepEqual(FIELD_TO_PPS_MAP.bits_per_pixel, [4, 5]);
});

test('short binary captures are zero-padded, including partial big-endian fields', () => {
  const short = Uint8Array.of(0x12, 0x5a, 0, 0x89, 0x30, 0x80, 0x04);
  const padded = new Uint8Array(128);
  padded.set(short);
  const config = decodePPSToDsc(short);
  assert.equal(config.pic_height, 1024);
  assert.deepEqual(config, decodePPSToDsc(padded));
  assert.deepEqual(encodeDscToPPS(config, undefined, short), padded);
  assert.deepEqual(decodePPSToDsc(Uint8Array.of(...padded, 0xff)), config);
});

test('mode changes cannot wrap or truncate the logical bit rate', () => {
  const config = { ...createEmptyDscConfig(), dsc_version_minor: 2, bits_per_pixel: 512 };
  assert.equal(changeMode(config, 'native_422', true).native_422, false);
  const native = { ...config, bits_per_pixel: 511.5, native_420: true, second_line_bpg_offset: 12 };
  assert.equal(changeMode(native, 'dsc_version_minor', 1).dsc_version_minor, 2);
  assert.equal(changeMode(native, 'native_420', false).native_420, true);
  assert.equal(changeMode(native, 'native_422', true).second_line_bpg_offset, 0);
});

test('editing an identifier leaves every other bit intact across both versions', () => {
  for (const version of [0x11, 0x12]) {
    for (let bit = 16; bit < 128 * 8; bit++) {
      const raw = new Uint8Array(128);
      raw[0] = version;
      raw[bit >> 3] = 1 << (bit % 8);
      const expected = raw.slice();
      expected[1] = 0x5a;
      const updated = { ...decodePPSToDsc(raw), pps_identifier: 0x5a };
      assert.deepEqual(encodeDscToPPS(updated, undefined, raw), expected);
    }
  }
});
