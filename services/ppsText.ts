import { SDE_DSC_PPS_SIZE } from '../types.ts';

export type PpsTextResult =
  | { ok: true; buffer: Uint8Array; byteCount: number }
  | { ok: false; error: 'empty' | 'invalid' | 'odd' };

export function parsePpsText(text: string): PpsTextResult {
  let source = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ').trim();

  // Accept one C initializer, without parsing header guards or array sizes as bytes.
  if (source.includes('{')) {
    source = source.replace(/^[ \t]*#[ \t]*(?:include|pragma|ifndef|ifdef|define|endif)\b[^\r\n]*/gm, '').trim();
    const initializer = /^(?:(?:\w+\s+)*\w+\s*\[\s*\w*\s*\]\s*=\s*)?\{([^{}]*)\}\s*;?$/.exec(source);
    if (!initializer) return { ok: false, error: 'invalid' };
    source = initializer[1];
  }

  const buffer = new Uint8Array(SDE_DSC_PPS_SIZE);
  let byteCount = 0;
  for (const token of source.split(/[\s,，:;；|]+/)) {
    if (!token) continue;
    const digits = token.replace(/^0x/i, '');
    if (!/^[\da-f]+$/i.test(digits)) return { ok: false, error: 'invalid' };
    const hex = digits.length === 1 && token.length === 3 ? '0' + digits : digits;
    if (hex.length % 2) return { ok: false, error: 'odd' };

    // Keep counting and validating beyond the payload, even when truncating.
    for (let i = 0; i < hex.length && byteCount + i / 2 < buffer.length; i += 2) {
      buffer[byteCount + i / 2] = Number.parseInt(hex.slice(i, i + 2), 16);
    }
    byteCount += hex.length / 2;
  }
  if (!byteCount) return { ok: false, error: 'empty' };
  return { ok: true, buffer, byteCount };
}

const hexByte = (byte: number) => byte.toString(16).padStart(2, '0').toUpperCase();

export function bufferToHex(buf: Uint8Array): string {
  return Array.from(buf, hexByte).join(' ');
}

export function formatCHeader(buf: Uint8Array): string {
  const rows: string[] = [];
  for (let i = 0; i < buf.length; i += 16) {
    const row = Array.from(buf.subarray(i, i + 16), byte => '0x' + hexByte(byte));
    rows.push('    ' + row.join(', ') + ',');
  }
  return `#ifndef DSC_PPS_CONFIG_H
#define DSC_PPS_CONFIG_H

#include <stdint.h>

static const uint8_t dsc_pps_payload[${buf.length}] = {
${rows.join('\n')}
};

#endif /* DSC_PPS_CONFIG_H */
`;
}
