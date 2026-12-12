import { useState } from 'react';
import type { DrmDscConfig, DrmDscRcRangeParameters } from '../types';
import { changeMode, fieldLimits } from '../services/dscService';
import type { FlagField, NumericField } from '../services/dscService';

export type FormSection = 'general' | 'rc' | 'tables';

interface DSCFormProps {
  config: DrmDscConfig;
  onChange: (config: DrmDscConfig) => void;
  language: 'en' | 'zh';
  section: FormSection;
  onSectionChange: (section: FormSection) => void;
  highlightKeys: string[];
  activeFields: string[];
  onHoverField: (key: string | null) => void;
}

interface NumberInputProps {
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

// Allow incomplete edits (e.g. a minus sign) without packing invalid values into the PPS.
function NumberInput({ label, value, min = 0, max, step = 1, disabled, onChange }: NumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      aria-label={label}
      title={`${min} … ${max}`}
      className="w-full min-w-0 bg-transparent font-mono text-sm tabular-nums outline-none invalid:text-rose-700 disabled:cursor-not-allowed"
      value={draft ?? value}
      min={min}
      max={max}
      step={step}
      required
      disabled={disabled}
      onChange={e => {
        const input = e.currentTarget;
        setDraft(input.value);
        if (input.validity.valid) onChange(input.valueAsNumber);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter' && e.currentTarget.reportValidity()) e.currentTarget.blur();
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

const rangeKeys = ['range_min_qp', 'range_max_qp', 'range_bpg_offset'] as const;

function DSCForm({ config, onChange, language, section, onSectionChange, highlightKeys, activeFields, onHoverField }: DSCFormProps) {
  const zh = language === 'zh';
  const [focused, setFocused] = useState<string | null>(null);
  const v12 = config.dsc_version_minor >= 2;
  const fractionalBpp = !Number.isInteger(config.bits_per_pixel);
  const largeBpp = config.bits_per_pixel > 511.5;
  const sections = {
    general: zh ? '基本参数' : 'General',
    rc: zh ? '速率控制' : 'Rate control',
    tables: zh ? 'RC 表格' : 'RC tables',
  };

  const interactions = (key: string) => ({
    onFocus: () => { setFocused(key); onHoverField(key); },
    onBlur: () => { setFocused(null); onHoverField(null); },
    onMouseEnter: () => { if (!focused) onHoverField(key); },
    onMouseLeave: () => { if (!focused) onHoverField(null); },
  });

  const styleFor = (key: string) => activeFields.includes(key)
    ? 'border-blue-400 bg-blue-50 ring-1 ring-blue-300'
    : highlightKeys.includes(key) ? 'border-rose-300 bg-rose-50' : 'border-slate-200 hover:border-slate-400';

  const number = (key: NumericField, label: string, disabled = false) => (
    <label key={key} {...interactions(key)} className={`field ${styleFor(key)}`}>
      <span>{label}</span>
      <NumberInput
        value={config[key]}
        label={key}
        disabled={disabled}
        {...fieldLimits(key, config)}
        min={key === 'dsc_version_minor' && fractionalBpp ? 2 : 0}
        onChange={value => onChange(key === 'dsc_version_minor'
          ? changeMode(config, key, value) : { ...config, [key]: value })}
      />
    </label>
  );

  const flag = (key: FlagField, label: string) => {
    const nativeFlag = key === 'native_422' || key === 'native_420';
    const toggled = changeMode(config, key, !config[key]);
    const disabled = (nativeFlag && !v12) || toggled === config;
    return (
      <label key={key} {...interactions(key)} className={`field flex-row! items-center justify-between cursor-pointer ${styleFor(key)}`}>
        <span>{label}</span>
        <input
          type="checkbox" checked={config[key]} disabled={disabled} aria-label={key}
          className="size-4 shrink-0 accent-blue-600"
          onChange={() => onChange(toggled)}
        />
      </label>
    );
  };

  const updateRange = (index: number, key: keyof DrmDscRcRangeParameters, value: number) => {
    const ranges = [...config.rc_range_params];
    ranges[index] = { ...ranges[index], [key]: value };
    onChange({ ...config, rc_range_params: ranges });
  };

  return (
    <div className="@container min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm">
      <nav className="flex gap-1 border-b border-slate-200 px-3" aria-label={zh ? '配置参数' : 'Configuration'}>
        {(Object.keys(sections) as FormSection[]).map(key => (
          <button
            key={key} type="button" aria-pressed={section === key}
            className={`px-2 @sm:px-4 py-3.5 text-sm font-semibold border-b-2 ${section === key
              ? 'text-blue-700 border-blue-600' : 'text-slate-500 border-transparent hover:text-slate-900'}`}
            onClick={() => onSectionChange(key)}
          >
            {sections[key]}
          </button>
        ))}
      </nav>
      {section === 'general' && (
        <div className="fields">
          {number('dsc_version_major', zh ? '主版本号' : 'Major version')}
          {number('dsc_version_minor', zh ? '次版本号' : 'Minor version')}
          {number('pps_identifier', zh ? 'PPS 标识符' : 'PPS identifier')}
          {number('bits_per_component', zh ? '分量位深 (BPC)' : 'Bits per component')}
          {number('bits_per_pixel', zh ? '逻辑 BPP × 16' : 'Logical BPP × 16')}
          {number('line_buf_depth', zh ? '行缓冲位深' : 'Line buffer depth')}
          {number('pic_width', zh ? '图像宽度' : 'Picture width')}
          {number('pic_height', zh ? '图像高度' : 'Picture height')}
          {number('slice_chunk_size', zh ? '切片块大小' : 'Slice chunk size')}
          {number('slice_width', zh ? '切片宽度' : 'Slice width')}
          {number('slice_height', zh ? '切片高度' : 'Slice height')}
          {flag('block_pred_enable', zh ? '块预测' : 'Block prediction')}
          {flag('convert_rgb', zh ? 'RGB 转换' : 'Convert RGB')}
          {flag('simple_422', 'Simple 4:2:2')}
          {flag('vbr_enable', zh ? '可变码率' : 'Enable VBR')}
          <h3 className="form-heading">DSC 1.2</h3>
          {flag('native_422', 'Native 4:2:2')}
          {flag('native_420', 'Native 4:2:0')}
          {!v12 && <p className="self-center text-xs text-slate-500">{zh ? '次版本号为 2 时可用' : 'Set minor version to 2 to enable'}</p>}
          {v12 && (largeBpp || fractionalBpp) && (
            <p className="col-span-full text-xs text-amber-800">
              {largeBpp
                ? (zh ? '切换到原生模式前，请将逻辑 BPP × 16 降至 511.5 或以下。' : 'Reduce logical BPP × 16 to 511.5 or less before enabling native mode.')
                : (zh ? '退出原生模式前，请将逻辑 BPP × 16 设为整数。' : 'Set logical BPP × 16 to an integer before leaving native mode.')}
            </p>
          )}
          {v12 && <>
            <div className="hidden @md:block" />
            {number('second_line_bpg_offset', zh ? '第二行 BPG 偏移' : '2nd line BPG offset', !config.native_420)}
            {number('nsl_bpg_offset', zh ? 'NSL BPG 偏移' : 'NSL BPG offset', !config.native_420)}
            {number('second_line_offset_adj', zh ? '第二行偏移调整' : '2nd line offset adj.', !config.native_420)}
          </>}
        </div>
      )}
      {section === 'rc' && (
        <div className="fields">
          {number('rc_model_size', zh ? 'RC 模型大小' : 'RC model size')}
          {number('rc_edge_factor', zh ? 'RC 边缘因子' : 'RC edge factor')}
          {number('initial_scale_value', zh ? '初始缩放值' : 'Initial scale value')}
          {number('rc_quant_incr_limit0', zh ? '量化增量上限 0' : 'RC quant incr. limit 0')}
          {number('rc_quant_incr_limit1', zh ? '量化增量上限 1' : 'RC quant incr. limit 1')}
          {number('rc_tgt_offset_low', zh ? '目标偏移下限' : 'RC target offset low')}
          {number('rc_tgt_offset_high', zh ? '目标偏移上限' : 'RC target offset high')}
          {number('initial_offset', zh ? '初始偏移' : 'Initial offset')}
          {number('final_offset', zh ? '最终偏移' : 'Final offset')}
          {number('scale_increment_interval', zh ? '缩放递增间隔' : 'Scale incr. interval')}
          {number('scale_decrement_interval', zh ? '缩放递减间隔' : 'Scale decr. interval')}
          {number('initial_xmit_delay', zh ? '初始传输延迟' : 'Initial transmit delay')}
          {number('initial_dec_delay', zh ? '初始解码延迟' : 'Initial decode delay')}
          {number('first_line_bpg_offset', zh ? '首行 BPG 偏移' : 'First line BPG offset')}
          {number('nfl_bpg_offset', zh ? '非首行 BPG 偏移' : 'NFL BPG offset')}
          {number('slice_bpg_offset', zh ? '切片 BPG 偏移' : 'Slice BPG offset')}
          {number('flatness_min_qp', zh ? '平坦度最小 QP' : 'Flatness min QP')}
          {number('flatness_max_qp', zh ? '平坦度最大 QP' : 'Flatness max QP')}
        </div>
      )}
      {section === 'tables' && (
        <div className="p-4">
          <h3 className="form-heading">{zh ? 'RC 缓冲区阈值' : 'RC buffer thresholds'}</h3>
          <div className="grid grid-cols-4 @md:grid-cols-7 gap-2 mt-2">
            {config.rc_buf_thresh.map((value, idx) => {
              const key = `rc_buf_thresh[${idx}]`;
              return (
                <label key={key} {...interactions(key)} className={`field px-2! ${styleFor(key)}`}>
                  <span>T{idx}</span>
                  <NumberInput label={key} value={value} max={255} onChange={value => {
                    const thresholds = [...config.rc_buf_thresh];
                    thresholds[idx] = value;
                    onChange({ ...config, rc_buf_thresh: thresholds });
                  }} />
                </label>
              );
            })}
          </div>
          <h3 className="form-heading mt-5">{zh ? 'RC 区间参数' : 'RC range parameters'}</h3>
          <table className="mt-2 w-full table-fixed text-left text-xs">
            <thead className="text-slate-600">
              <tr><th className="w-10">#</th><th>Min QP</th><th>Max QP</th><th>BPG (−32…31)</th></tr>
            </thead>
            <tbody>
              {config.rc_range_params.map((range, idx) => {
                const key = `rc_range_params[${idx}]`;
                return (
                  <tr key={key} {...interactions(key)} className={`border-b ${styleFor(key)}`}>
                    <th className="font-mono text-slate-500">{idx}</th>
                    {rangeKeys.map(field => (
                      <td key={field} className="py-1.5 px-1 focus-within:bg-blue-100 has-invalid:bg-rose-100">
                        <NumberInput label={`${key}.${field}`} value={range[field]}
                          min={field === 'range_bpg_offset' ? -32 : 0} max={31}
                          onChange={value => updateRange(idx, field, value)} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default DSCForm;
