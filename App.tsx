import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Languages, Microchip } from 'lucide-react';
import { createEmptyDscConfig } from './types';
import { compareDscConfigs, decodePPSToDsc, encodeDscToPPS, FIELD_TO_PPS_MAP, PPS_BYTE_TO_FIELDS } from './services/dscService';
import DSCForm from './components/DSCForm';
import type { FormSection } from './components/DSCForm';
import FieldInfoPanel from './components/FieldInfoPanel';
import PpsPanel from './components/PpsPanel';

const emptyIndices: number[] = [];
const initialPps = () => encodeDscToPPS(createEmptyDscConfig());

function sectionForByte(index: number): FormSection {
  if (index >= 44 && index <= 87) return 'tables';
  if (index >= 16 && index <= 43) return 'rc';
  return 'general';
}

export default function App() {
  const [language, setLanguage] = useState<'en' | 'zh'>(() => navigator.language.startsWith('zh') ? 'zh' : 'en');
  const zh = language === 'zh';
  useEffect(() => { document.documentElement.lang = language; }, [language]);

  // Keep the actual captures as the source of truth, including bytes with no mapped field.
  const [bufferA, setBufferA] = useState(initialPps);
  const [bufferB, setBufferB] = useState(initialPps);
  const configA = useMemo(() => decodePPSToDsc(bufferA), [bufferA]);
  const configB = useMemo(() => decodePPSToDsc(bufferB), [bufferB]);
  const [compare, setCompare] = useState(false);
  const [section, setSection] = useState<FormSection>('general');
  const [field, setField] = useState<string | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const byte = selected ?? hovered;
  const fields = field ? [field] : byte === null ? [] : PPS_BYTE_TO_FIELDS[byte] ?? [];

  const selectByte = useCallback((index: number | null) => {
    setSelected(index);
    if (index !== null && PPS_BYTE_TO_FIELDS[index]) setSection(sectionForByte(index));
  }, []);

  const differences = useMemo(() => compare ? compareDscConfigs(configA, configB) : [], [compare, configA, configB]);
  const byteDiffs = useMemo(() => compare ? bufferA.reduce((n, value, i) => n + Number(value !== bufferB[i]), 0) : 0,
    [compare, bufferA, bufferB]);

  function renderEditor(side: 'A' | 'B') {
    const isA = side === 'A';
    const buffer = isA ? bufferA : bufferB;
    const update = isA ? setBufferA : setBufferB;
    const config = isA ? configA : configB;
    return (
      <section aria-label={`PPS ${side}`} className={`grid min-w-0 items-start gap-5 ${compare ? '' : 'md:grid-cols-[0.95fr_1.05fr]'}`}>
        <div className={compare ? 'min-w-0' : 'min-w-0 md:sticky md:top-4'}>
          <PpsPanel
            side={side} language={language} config={config} buffer={buffer} onChange={update}
            diffBuffer={compare ? (isA ? bufferB : bufferA) : undefined}
            highlightIndices={field ? FIELD_TO_PPS_MAP[field] : emptyIndices}
            onHoverByte={setHovered} onSelect={selectByte}
          />
          {!compare && <FieldInfoPanel embedded fieldKeys={fields} language={language} />}
        </div>
        <DSCForm
          config={config} language={language} activeFields={fields} onHoverField={setField}
          section={section} onSectionChange={setSection} highlightKeys={differences}
          onChange={next => update(encodeDscToPPS(next, undefined, buffer))}
        />
      </section>
    );
  }

  return (
    <main className={`mx-auto max-w-7xl px-3 lg:px-6 pb-[36dvh] ${compare ? '' : 'md:pb-6'}`}>
      <header className="flex flex-wrap items-center justify-between gap-3 py-4 lg:py-7">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-blue-600 text-white shadow-sm"><Microchip /></span>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">VESA DSC <span className="text-blue-600">{zh ? 'PPS 生成器' : 'PPS Generator'}</span></h1>
            <p className="text-xs sm:text-sm text-slate-500">{zh ? '编辑和对比 128 字节的图像参数集' : 'Edit and compare 128-byte picture parameter sets'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button className="tool h-9!" onClick={() => setLanguage(zh ? 'en' : 'zh')}>
            <Languages /> {zh ? 'English' : '中文'}
          </button>
          <button className="tool primary h-9!" aria-pressed={compare} onClick={() => setCompare(!compare)}>
            <ArrowLeftRight /> {compare ? (zh ? '退出对比' : 'Exit comparison') : (zh ? '对比 A / B' : 'Compare A / B')}
          </button>
        </div>
      </header>

      {compare && (
        <div role="status" className={`mb-4 rounded-lg border px-4 py-3 text-sm ${byteDiffs
          ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
          {byteDiffs ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{zh
                ? `${byteDiffs} 个字节不同 · ${differences.length} 个字段不同`
                : `Different bytes: ${byteDiffs} · Different fields: ${differences.length}`}</span>
              <div className="flex max-h-20 flex-wrap gap-1 overflow-auto">
                {differences.map(key => (
                  <button key={key} className="rounded bg-white border border-rose-200 px-1.5 py-0.5 font-mono text-xs hover:border-rose-500"
                    onClick={() => setSection(sectionForByte(FIELD_TO_PPS_MAP[key][0]))}
                    onMouseEnter={() => setField(key)} onMouseLeave={() => setField(null)}>
                    {key}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={17} />{zh ? 'A 和 B 的 128 个字节完全一致' : 'All 128 bytes match'}
            </div>
          )}
        </div>
      )}
      <div className={compare ? 'grid grid-cols-1 md:grid-cols-2 items-start gap-5' : ''}>
        {renderEditor('A')}
        {compare && renderEditor('B')}
      </div>
      {compare && <FieldInfoPanel fieldKeys={fields} language={language} />}
    </main>
  );
}
