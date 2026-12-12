import { createEmptyDscConfig, DSC_NUM_BUF_RANGES, SDE_DSC_PPS_SIZE } from '../types.ts';
import type { DrmDscConfig } from '../types.ts';

// Each entry is [PPS byte, bit width, optional shift]. Multi-byte values are big-endian.
// The codec, form limits and byte highlighting all use the same layout.
const numbers = {
  dsc_version_major: [0, 4, 4],
  dsc_version_minor: [0, 4],
  pps_identifier: [1, 8],
  line_buf_depth: [3, 4],
  bits_per_component: [3, 4, 4],
  bits_per_pixel: [4, 10],
  pic_height: [6, 16],
  pic_width: [8, 16],
  slice_height: [10, 16],
  slice_width: [12, 16],
  slice_chunk_size: [14, 16],
  initial_xmit_delay: [16, 10],
  initial_dec_delay: [18, 16],
  initial_scale_value: [21, 6],
  scale_increment_interval: [22, 16],
  scale_decrement_interval: [24, 12],
  first_line_bpg_offset: [27, 5],
  nfl_bpg_offset: [28, 16],
  slice_bpg_offset: [30, 16],
  initial_offset: [32, 16],
  final_offset: [34, 16],
  flatness_min_qp: [36, 5],
  flatness_max_qp: [37, 5],
  rc_model_size: [38, 16],
  rc_edge_factor: [40, 4],
  rc_quant_incr_limit0: [41, 5],
  rc_quant_incr_limit1: [42, 5],
  rc_tgt_offset_high: [43, 4, 4],
  rc_tgt_offset_low: [43, 4],
  second_line_bpg_offset: [89, 5],
  nsl_bpg_offset: [90, 16],
  second_line_offset_adj: [92, 16],
} as const;

const flags = {
  block_pred_enable: [4, 5],
  convert_rgb: [4, 4],
  simple_422: [4, 3],
  vbr_enable: [4, 2],
  native_422: [88, 0],
  native_420: [88, 1],
} as const;

export type NumericField = keyof typeof numbers;
export type FlagField = keyof typeof flags;
const numericKeys = Object.keys(numbers) as NumericField[];
const flagKeys = Object.keys(flags) as FlagField[];

export function isNative(dsc: DrmDscConfig) {
  return dsc.dsc_version_minor >= 2 && (dsc.native_420 || dsc.native_422);
}

export function fieldLimits(key: NumericField, dsc: DrmDscConfig) {
  const step = key === 'bits_per_pixel' && isNative(dsc) ? 0.5 : 1;
  return { max: ((1 << numbers[key][1]) - 1) * step, step };
}

// Constrain form edits only. Raw captures can contain conflicting flags and must remain inspectable.
export function changeMode(dsc: DrmDscConfig, field: FlagField | 'dsc_version_minor', value: boolean | number) {
  const next = { ...dsc, [field]: value };
  if (next.dsc_version_minor < 2 || (field === 'simple_422' && value)) {
    next.native_422 = next.native_420 = false;
  } else if (value && (field === 'native_422' || field === 'native_420')) {
    next.simple_422 = false;
    next.native_422 = field === 'native_422';
    next.native_420 = field === 'native_420';
  }
  // A new mode must still represent the same logical rate in the 10-bit PPS field.
  const { max, step } = fieldLimits('bits_per_pixel', next);
  if (next.bits_per_pixel > max || next.bits_per_pixel % step !== 0) return dsc;
  if (dsc.native_420 && !next.native_420) {
    next.second_line_bpg_offset = next.nsl_bpg_offset = next.second_line_offset_adj = 0;
  }
  return next;
}

/** Short captures are common in register dumps. The missing tail is all zeros. */
function copyPps(source?: Uint8Array) {
  const buf = new Uint8Array(SDE_DSC_PPS_SIZE);
  if (source) buf.set(source.subarray(0, SDE_DSC_PPS_SIZE));
  return buf;
}

/** Encode over an optional original capture, preserving every reserved bit. */
export function encodeDscToPPS(dsc: DrmDscConfig, ppsId = dsc.pps_identifier, original?: Uint8Array): Uint8Array {
  const buf = copyPps(original);
  const view = new DataView(buf.buffer);
  const v12 = dsc.dsc_version_minor >= 2;
  // On an explicit version downgrade, remove the now-inapplicable DSC 1.2 extension.
  if (!v12 && (buf[0] & 15) >= 2) buf.fill(0, 88, 94);

  for (const key of numericKeys) {
    const [offset, width, shift = 0] = numbers[key];
    if (offset >= 88 && !v12) continue;
    let value = key === 'pps_identifier' ? ppsId : dsc[key];
    if (key === 'bits_per_pixel' && isNative(dsc)) value *= 2;
    const mask = ((1 << width) - 1) << shift;
    if (width > 8) {
      view.setUint16(offset, (view.getUint16(offset) & ~mask) | (value & mask));
    } else {
      buf[offset] = (buf[offset] & ~mask) | ((value << shift) & mask);
    }
  }
  for (const key of flagKeys) {
    const [offset, bit] = flags[key];
    if (offset >= 88 && !v12) continue;
    buf[offset] = (buf[offset] & ~(1 << bit)) | (Number(dsc[key]) << bit);
  }
  buf.set(dsc.rc_buf_thresh, 44);
  for (let i = 0; i < DSC_NUM_BUF_RANGES; i++) {
    const range = dsc.rc_range_params[i];
    view.setUint16(58 + i * 2, ((range.range_min_qp & 31) << 11)
      | ((range.range_max_qp & 31) << 6) | (range.range_bpg_offset & 63));
  }
  return buf;
}

export function decodePPSToDsc(source: Uint8Array): DrmDscConfig {
  const buf = source.length === SDE_DSC_PPS_SIZE ? source : copyPps(source);
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const dsc = createEmptyDscConfig();
  const v12 = (buf[0] & 15) >= 2;
  for (const key of numericKeys) {
    const [offset, width, shift = 0] = numbers[key];
    if (offset >= 88 && !v12) continue;
    const value = width > 8 ? view.getUint16(offset) : buf[offset];
    dsc[key] = (value >> shift) & ((1 << width) - 1);
  }
  for (const key of flagKeys) {
    const [offset, bit] = flags[key];
    if (offset >= 88 && !v12) continue;
    dsc[key] = !!(buf[offset] & (1 << bit));
  }
  if (isNative(dsc)) dsc.bits_per_pixel /= 2;
  for (let i = 0; i < DSC_NUM_BUF_RANGES - 1; i++) dsc.rc_buf_thresh[i] = buf[44 + i];
  for (let i = 0; i < DSC_NUM_BUF_RANGES; i++) {
    const value = view.getUint16(58 + i * 2);
    const bpg = value & 63;
    dsc.rc_range_params[i] = {
      range_min_qp: value >> 11,
      range_max_qp: (value >> 6) & 31,
      range_bpg_offset: bpg >= 32 ? bpg - 64 : bpg,
    };
  }
  return dsc;
}

export const PPS_BYTE_TO_FIELDS: Record<number, string[]> = {};
export const FIELD_TO_PPS_MAP: Record<string, number[]> = {};

function mapField(key: string, start: number, twoBytes = false) {
  const indices = twoBytes ? [start, start + 1] : [start];
  FIELD_TO_PPS_MAP[key] = indices;
  for (const index of indices) (PPS_BYTE_TO_FIELDS[index] ??= []).push(key);
}

for (const key of numericKeys) mapField(key, numbers[key][0], numbers[key][1] > 8);
for (const key of flagKeys) mapField(key, flags[key][0]);
for (let i = 0; i < DSC_NUM_BUF_RANGES - 1; i++) mapField(`rc_buf_thresh[${i}]`, 44 + i);
for (let i = 0; i < DSC_NUM_BUF_RANGES; i++) mapField(`rc_range_params[${i}]`, 58 + i * 2, true);

export function compareDscConfigs(a: DrmDscConfig, b: DrmDscConfig): string[] {
  const diffs: string[] = [];
  for (const key of [...numericKeys, ...flagKeys]) {
    if (a[key] !== b[key]) diffs.push(key);
  }
  a.rc_buf_thresh.forEach((threshold, i) => {
    if (threshold !== b.rc_buf_thresh[i]) diffs.push(`rc_buf_thresh[${i}]`);
  });
  a.rc_range_params.forEach((range, i) => {
    const other = b.rc_range_params[i];
    if (range.range_min_qp !== other.range_min_qp || range.range_max_qp !== other.range_max_qp
        || range.range_bpg_offset !== other.range_bpg_offset) diffs.push(`rc_range_params[${i}]`);
  });
  return diffs;
}
