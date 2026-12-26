import CommitField from './CommitField';
import { useThemeStore } from '../../stores/themeStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { styleColor } from '../../editor/canvasStyle';
import type { Swatch } from '../../editor/styleChanges';
import { parseColour } from '../../utils/styleInput';

/** A palette, transparent, and any colour by eye or by its code. */
export default function ColorPicker({
  label,
  colors,
  role,
  value,
  onChange,
}: {
  label: string;
  colors: Swatch[];
  /** What the colour is for: the board look shows each palette colour its own way. */
  role: 'stroke' | 'fill';
  /** null: the selection's colours differ */
  value: string | null;
  onChange: (color: string) => void;
}) {
  const dark = useThemeStore((s) => s.theme === 'dark');
  const canvasStyle = useCanvasStyleStore((s) => s.style);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1">
        {colors.map(({ value: color, name }) => (
          <button
            key={color}
            className={`mavis-color h-6 w-6 rounded-md border transition-transform duration-100 hover:scale-110 ${
              value === color ? 'border-ui-accent ring-2 ring-ui-accent/30' : 'border-black/10'
            }`}
            // As the canvas draws it for you; what's stored is the palette's colour
            style={{ backgroundColor: styleColor(color, role, canvasStyle) }}
            onClick={() => onChange(color)}
            title={name}
            aria-label={`${label}: ${name}`}
            aria-pressed={value === color}
          />
        ))}
        <button
          className={`h-6 w-6 rounded-md border transition-transform duration-100 hover:scale-110 ${
            value === 'transparent'
              ? 'border-ui-accent ring-2 ring-ui-accent/30'
              : 'border-ui-border'
          }`}
          style={{
            background:
              'linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%), linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%)',
            backgroundSize: '6px 6px',
            backgroundPosition: '0 0, 3px 3px',
          }}
          onClick={() => onChange('transparent')}
          title="Transparent"
          aria-label={`${label}: transparent`}
          aria-pressed={value === 'transparent'}
        />
      </div>
      <div className="flex gap-1 items-center">
        {/* The colour as stored, beside its code: the swatches above show
            colours as the board does (inverted on the dark one) */}
        <input
          type="color"
          value={value === null || value === 'transparent' ? '#ffffff' : value}
          onChange={(e) => onChange(e.target.value)}
          className="w-6 h-6 cursor-pointer border-0 p-0"
          aria-label={`${label}: pick any`}
          title={
            dark ? 'The colour as stored; the dark board shows it inverted' : 'Pick any colour'
          }
        />
        <CommitField
          value={value ?? ''}
          parse={parseColour}
          onCommit={onChange}
          className="min-w-0 flex-1 text-xs border border-ui-border rounded px-1 py-0.5"
          placeholder={value === null ? 'Mixed' : '#hex'}
          aria-label={`${label} (hex)`}
          spellCheck={false}
        />
      </div>
    </div>
  );
}
