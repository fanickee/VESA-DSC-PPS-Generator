import { memo, useEffect, useMemo, useState } from 'react';
import { Check, ClipboardPaste, Copy, CopyPlus, FileDown, X } from 'lucide-react';
import { SDE_DSC_PPS_SIZE } from '../types';
import type { DrmDscConfig } from '../types';
import { bufferToHex, formatCHeader, parsePpsText } from '../services/ppsText';
import HexViewer from './HexViewer';

interface PpsPanelProps {
  side: 'A' | 'B';
  language: 'en' | 'zh';
  config: DrmDscConfig;
  buffer: Uint8Array;
  diffBuffer?: Uint8Array;
  onChange: (buffer: Uint8Array) => void;
  highlightIndices: number[];
  onHoverByte: (index: number | null) => void;
  onSelect: (index: number | null) => void;
}

const ByteGrid = memo(HexViewer);

function exportHeader(buffer: Uint8Array, side: 'A' | 'B') {
  const blob = new Blob([formatCHeader(buffer)], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = side === 'A' ? 'dsc_pps_config.h' : 'dsc_pps_config_b.h';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function PpsPanel({ side, language, config, buffer, diffBuffer, onChange, ...gridProps }: PpsPanelProps) {
  const zh = language === 'zh';
  const [importOpen, setImportOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const parsed = useMemo(() => parsePpsText(draft), [draft]);
  const delta = parsed.ok ? SDE_DSC_PPS_SIZE - parsed.byteCount : 0;
  const importLabel = zh ? '导入 HEX' : 'Import HEX';

  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = setTimeout(() => setCopy('idle'), 1800);
    return () => clearTimeout(timer);
  }, [copy]);

  async function copyHex() {
    try {
      await navigator.clipboard.writeText(bufferToHex(buffer));
      setCopy('copied');
    } catch {
      setCopy('manual');
    }
  }

  function applyImport() {
    if (!parsed.ok) return;
    onChange(parsed.buffer);
    setDraft('');
    setImportOpen(false);
  }

  return (
    <div className="@container min-w-0 rounded-xl bg-white border border-slate-200 shadow-sm">
      <div className="pps-actions flex items-center flex-wrap gap-2 p-3">
        <h2 className="flex items-center gap-2 mr-auto text-sm font-semibold">
          <span className={`grid place-items-center size-7 rounded-md text-white ${side === 'A' ? 'bg-blue-600' : 'bg-teal-600'}`}>{side}</span>
          <span className="@max-[34rem]:hidden">PPS</span>
        </h2>
        {side === 'B' && diffBuffer && (
          <button className="tool" onClick={() => onChange(diffBuffer.slice())}>
            <CopyPlus /> {zh ? '克隆 A' : 'Clone A'}
          </button>
        )}
        <button className="tool" aria-expanded={importOpen} onClick={() => setImportOpen(open => !open)}>
          <ClipboardPaste /> {importLabel}
        </button>
        <button className="tool" onClick={copyHex} aria-live="polite">
          {copy === 'copied' ? <><Check />{zh ? '已复制' : 'Copied'}</> : <><Copy />{zh ? '复制 HEX' : 'Copy HEX'}</>}
        </button>
        <button className="tool" onClick={() => exportHeader(buffer, side)}>
          <FileDown /> {zh ? '导出 .h' : 'Export .h'}
        </button>
      </div>
      {copy === 'manual' && (
        <div className="flex gap-2 items-center px-3 pb-3">
          <label className="flex-1 text-xs text-slate-600">
            {zh ? '剪贴板不可用，请手动复制' : 'Clipboard unavailable. Select and copy the text below.'}
            <textarea readOnly autoFocus className="hex-text" value={bufferToHex(buffer)} onFocus={e => e.target.select()} />
          </label>
          <button className="tool" onClick={() => setCopy('idle')} aria-label={zh ? '关闭' : 'Close'}><X /></button>
        </div>
      )}
      {importOpen && (
        <div className="px-3 pb-3">
          <textarea
            autoFocus spellCheck={false} className="hex-text h-24" aria-label={`${importLabel} ${side}`}
            placeholder={zh ? '粘贴十六进制字节或 C 数组，如 12 00 00 89 30 80' : 'Paste hex bytes or a C array, e.g. 12 00 00 89 30 80'}
            value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') setImportOpen(false);
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) applyImport();
            }}
          />
          <div className="flex items-center gap-2 mt-2">
            <span role="status" className="mr-auto text-xs text-slate-600">
              {parsed.ok ? <>
                {parsed.byteCount} / {SDE_DSC_PPS_SIZE} {zh ? '字节' : 'bytes'}
                {delta > 0 && <span>{zh ? ` · 末尾自动补 ${delta} 个 00` : ` · zero-pad ${delta} bytes`}</span>}
                {delta < 0 && <span className="text-amber-800">{zh ? ` · 截去末尾 ${-delta} 字节` : ` · discard last ${-delta} bytes`}</span>}
              </> : parsed.error === 'empty' ? (zh ? '短包自动补零' : 'Short inputs are zero-padded') : (
                <span className="text-rose-700">{parsed.error === 'odd'
                  ? (zh ? '字节不完整，请检查十六进制位数' : 'Incomplete hex byte')
                  : (zh ? '请检查十六进制字符或数组格式' : 'Invalid hex or array format')}</span>
              )}
            </span>
            <button className="tool" onClick={() => setImportOpen(false)}>{zh ? '取消' : 'Cancel'}</button>
            <button className="tool primary" onClick={applyImport} disabled={!parsed.ok}>{zh ? '导入' : 'Import'}</button>
          </div>
        </div>
      )}
      <ByteGrid buffer={buffer} onChange={onChange} language={language} diffBuffer={diffBuffer} {...gridProps} />
      <dl className="flex flex-wrap justify-between gap-2 px-3 py-3 text-xs text-slate-500">
        <div><dt>{zh ? '版本' : 'Version'}</dt><dd>DSC {config.dsc_version_major}.{config.dsc_version_minor}</dd></div>
        <div><dt>{zh ? '图像' : 'Picture'}</dt><dd>{config.pic_width} × {config.pic_height}</dd></div>
        <div><dt>{zh ? '切片' : 'Slice'}</dt><dd>{config.slice_width} × {config.slice_height}</dd></div>
        <div><dt>{zh ? '逻辑 BPP' : 'Logical BPP'}</dt><dd>{config.bits_per_pixel / 16}</dd></div>
      </dl>
    </div>
  );
}

export default memo(PpsPanel);
