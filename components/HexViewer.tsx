import React, { useRef, useState } from 'react';

interface HexViewerProps {
  buffer: Uint8Array;
  language: 'en' | 'zh';
  onChange?: (buffer: Uint8Array) => void;
  diffBuffer?: Uint8Array;
  highlightIndices?: number[];
  onHoverByte?: (index: number | null) => void;
  onSelect?: (index: number | null) => void;
}

const columns = 16;
const arrowOffsets: Record<string, number> = {
  ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns,
};

const HexViewer: React.FC<HexViewerProps> = ({
  buffer,
  language,
  onChange,
  diffBuffer,
  highlightIndices = [],
  onHoverByte,
  onSelect,
}) => {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [tabIdx, setTabIdx] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const invalidHex = language === 'zh' ? '请输入 1 至 2 位十六进制数' : 'Enter one or two hex digits';

  const startEdit = (idx: number) => {
    if (!onChange) return;
    setEditingIdx(idx);
    onSelect?.(idx);
  };

  // All edits finish on blur, including Enter and Escape returning focus to the cell.
  const finishEdit = (idx: number, input: HTMLInputElement) => {
    if (input.validity.valid) {
      const value = Number.parseInt(input.value, 16);
      if (value !== buffer[idx] && onChange) {
        const next = buffer.slice();
        next[idx] = value;
        onChange(next);
      }
    }
    setEditingIdx(null);
    onSelect?.(null);
  };

  return (
    <div className="@container overflow-x-auto bg-slate-900 text-slate-200 p-2 font-mono text-xs">
      <div className="grid min-w-[20rem] grid-cols-[auto_1fr] gap-x-2 gap-y-1">
        {Array.from({ length: Math.ceil(buffer.length / columns) }, (_, rowIdx) => {
          const offset = rowIdx * columns;
          return (
            <React.Fragment key={offset}>
              <div className="text-slate-400 border-r border-slate-700 pr-2 flex items-center select-none">
                {offset.toString(16).padStart(3, '0').toUpperCase()}
              </div>
              <div className="grid grid-cols-[repeat(16,minmax(0,1fr))] gap-x-0.5 @md:gap-x-1">
                {Array.from(buffer.subarray(offset, offset + columns), (byte, byteIdx) => {
                  const totalIdx = offset + byteIdx;
                  const hex = byte.toString(16).padStart(2, '0').toUpperCase();
                  const isDifferent = diffBuffer && diffBuffer[totalIdx] !== byte;
                  const isEditing = editingIdx === totalIdx;
                  const isHighlighted = highlightIndices.includes(totalIdx);
                  const diffLabel = isDifferent ? (language === 'zh' ? '，有差异' : ', different') : '';

                  return (
                    <div
                      key={totalIdx}
                      title={`PPS ${totalIdx}`}
                      onMouseEnter={() => onHoverByte?.(totalIdx)}
                      onMouseLeave={() => onHoverByte?.(null)}
                      className="relative h-6 text-xs @md:text-sm leading-none"
                    >
                      <button
                        ref={button => { buttons.current[totalIdx] = button; }}
                        type="button"
                        aria-label={`PPS ${totalIdx}, 0x${hex}${diffLabel}`}
                        aria-hidden={isEditing}
                        tabIndex={tabIdx === totalIdx && !isEditing ? 0 : -1}
                        onFocus={() => { setTabIdx(totalIdx); onHoverByte?.(totalIdx); }}
                        onBlur={() => onHoverByte?.(null)}
                        onClick={() => startEdit(totalIdx)}
                        onKeyDown={e => {
                          const delta = arrowOffsets[e.key];
                          if (!delta) return;
                          e.preventDefault();
                          buttons.current[totalIdx + delta]?.focus();
                        }}
                        className={`w-full h-full cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-sky-300
                          ${isDifferent ? 'bg-rose-900 text-rose-100 font-bold hover:bg-rose-800'
                            : isHighlighted ? 'bg-blue-600 text-white' : 'hover:bg-slate-700 hover:text-white'}
                          ${isHighlighted ? 'ring-1 ring-sky-300' : ''}`}
                      >
                        {hex}
                      </button>
                      {isEditing && (
                        <input
                          autoFocus
                          aria-label={language === 'zh' ? `编辑 PPS ${totalIdx}` : `Edit PPS ${totalIdx}`}
                          defaultValue={hex}
                          required
                          pattern="[0-9a-fA-F]{1,2}"
                          spellCheck={false}
                          autoComplete="off"
                          onFocus={e => e.currentTarget.select()}
                          onInput={e => {
                            const input = e.currentTarget;
                            input.setCustomValidity(input.validity.patternMismatch || !input.value ? invalidHex : '');
                          }}
                          onKeyDown={e => {
                            const input = e.currentTarget;
                            if (e.key === 'Escape') {
                              input.value = input.defaultValue;
                            } else if (e.key === 'Enter') {
                              if (!input.reportValidity()) {
                                input.select();
                                return;
                              }
                            } else return;
                            e.preventDefault();
                            buttons.current[totalIdx]?.focus();
                          }}
                          onBlur={e => finishEdit(totalIdx, e.currentTarget)}
                          className="absolute inset-0 z-10 w-full h-full rounded bg-white text-slate-950 text-center uppercase font-bold outline-none ring-2 ring-sky-400 invalid:bg-rose-100 invalid:ring-rose-500"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};

export default HexViewer;
