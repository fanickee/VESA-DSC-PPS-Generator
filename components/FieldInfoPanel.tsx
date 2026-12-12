import React, { useId, useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import { DSC_FIELD_DEFINITIONS } from '../services/dscDefinitions';

interface FieldInfoPanelProps {
  fieldKeys: string[];
  embedded?: boolean;
  language: 'en' | 'zh';
}

const FieldInfoPanel: React.FC<FieldInfoPanelProps> = ({ fieldKeys, language, embedded }) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const contentId = useId();
  const keys = fieldKeys.filter(key => DSC_FIELD_DEFINITIONS[key]);
  const zh = language === 'zh';
  const title = zh ? '字段详情' : 'Field details';
  const hint = fieldKeys.length
    ? (zh ? '暂无字段说明' : 'No description available')
    : (zh ? '选择字段或 PPS 字节' : 'Select a field or PPS byte');
  const Chevron = isExpanded ? ChevronDown : ChevronUp;

  return (
    <aside
      aria-label={title}
      className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[33dvh] flex-col border-t border-slate-200 bg-white shadow-md
        ${embedded ? 'md:static md:mt-4 md:rounded-xl md:border md:overflow-hidden md:shadow-sm' : ''}`}
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={contentId}
        onClick={() => setIsExpanded(open => !open)}
        className="shrink-0 cursor-pointer bg-slate-50 text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600"
      >
        <span className="mx-auto flex h-10 max-w-7xl items-center gap-2 px-4 text-xs">
          <Info aria-hidden="true" size={16} className="shrink-0 text-blue-600" />
          <span className="shrink-0 font-semibold">{title}</span>
          {keys.length > 0 ? (
            <span className="rounded bg-blue-100 px-1.5 text-blue-800">{keys.length}</span>
          ) : isExpanded && (
            <span className="truncate text-slate-500">{hint}</span>
          )}
          <Chevron aria-hidden="true" size={16} className="ml-auto shrink-0" />
        </span>
      </button>

      <div
        key={keys.join(',')}
        id={contentId}
        hidden={!isExpanded || !keys.length}
        className="min-h-0 overflow-y-auto overscroll-contain border-t border-slate-200"
      >
        <div className="mx-auto max-w-7xl divide-y divide-slate-100">
          {keys.map(key => {
            const info = DSC_FIELD_DEFINITIONS[key];
            return (
              <div key={key} className={`grid gap-2 px-4 py-3 [overflow-wrap:anywhere] ${embedded ? '' : 'md:grid-cols-[16rem_1fr] md:gap-4'}`}>
                <div>
                  <h3 className="font-mono text-sm font-bold text-blue-700">{info.label}</h3>
                  <p className="mt-1 font-mono text-xs text-slate-500">{info.pps}</p>
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{info.description[language]}</p>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
};

export default FieldInfoPanel;
