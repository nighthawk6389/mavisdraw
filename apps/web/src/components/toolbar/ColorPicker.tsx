import CommitField from './CommitField';
import { useThemeStore } from '../../stores/themeStore';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import { useRecentColours } from '../../stores/recentColoursStore';
import { styleColor } from '../../editor/canvasStyle';
import type { Swatch } from '../../editor/styleChanges';
import { parseColour } from '../../utils/styleInput';

/** See-through, or no colour at all: the squares behind nothing. */
const CHECKS = {
  background:
    'linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%), linear-gradient(45deg, #ccc 25%, transparent 25%, transparent 75%, #ccc 75%)',
  backgroundSize: '6px 6px',
  backgroundPosition: '0 0, 3px 3px',
};

/** Shown as the canvas shows it: turned with it in the dark theme, but not what's on paper. */
const swatch = (onPaper: boolean) => (onPaper ? 'dark:border-white/20' : 'mavis-color');

const SWATCH = 'h-6 w-6 rounded-md border transition-transform duration-100 hover:scale-110';

/** A palette to pick one colour from, and none. */
export function Swatches({
  label,
  colors,
  role,
  value,
  none,
  onPaper = false,
  onPick,
}: {
  label: string;
  colors: Swatch[];
  /** What the colour is for: the board look shows each palette colour its own way. */
  role: 'stroke' | 'fill';
  /** The one it has now; null: none of them */
  value: string | null;
  /** A last one for no colour: what it's called, and whether that's what it has. */
  none?: { name: string; current: boolean; onPick: () => void };
  /** For a sticky note, or words on one: their colours are the same in the dark theme. */
  onPaper?: boolean;
  onPick: (color: string) => void;
}) {
  const canvasStyle = useCanvasStyleStore((s) => s.style);
  return (
    <div className="flex flex-wrap gap-1">
      {colors.map(({ value: color, name }) => (
        <button
          key={color}
          type="button"
          className={`${swatch(onPaper)} ${SWATCH} ${
            value === color ? 'border-ui-accent ring-2 ring-ui-accent/30' : 'border-black/10'
          }`}
          // As the canvas draws it for you; what's stored is the palette's colour
          style={{ backgroundColor: styleColor(color, role, canvasStyle) }}
          onClick={() => onPick(color)}
          title={name}
          aria-label={`${label}: ${name}`}
          aria-pressed={value === color}
        />
      ))}
      {none && (
        <button
          type="button"
          className={`${SWATCH} ${
            none.current ? 'border-ui-accent ring-2 ring-ui-accent/30' : 'border-ui-border'
          }`}
          style={CHECKS}
          onClick={none.onPick}
          title={none.name}
          aria-label={`${label}: ${none.name.toLowerCase()}`}
          aria-pressed={none.current}
        />
      )}
    </div>
  );
}

/** A palette, transparent, those used lately, and any colour by eye or by its code. */
export default function ColorPicker({
  label,
  colors,
  role,
  value,
  onPaper,
  onChange,
}: {
  label: string;
  colors: Swatch[];
  role: 'stroke' | 'fill';
  /** null: the selection's colours differ */
  value: string | null;
  onPaper?: boolean;
  onChange: (color: string) => void;
}) {
  const dark = useThemeStore((s) => s.theme === 'dark');
  const recent = useRecentColours((s) => s.colours);
  const others = recent.filter((c) => !colors.some((swatch) => swatch.value === c));
  const pickOwn = (color: string, byEye: boolean) => {
    if (color !== 'transparent' && !colors.some((swatch) => swatch.value === color)) {
      useRecentColours.getState().used(color, byEye);
    }
    onChange(color);
  };
  return (
    <div className="flex flex-col gap-1">
      <Swatches
        label={label}
        colors={colors}
        role={role}
        value={value}
        onPaper={onPaper}
        none={{
          name: 'Transparent',
          current: value === 'transparent',
          onPick: () => onChange('transparent'),
        }}
        onPick={onChange}
      />
      {others.length > 0 && (
        <div role="group" aria-label="Used lately" title="Used lately">
          <Swatches
            label={label}
            colors={others.map((color) => ({ value: color, name: color }))}
            role={role}
            value={value}
            onPaper={onPaper}
            onPick={onChange}
          />
        </div>
      )}
      <div className="flex gap-1 items-center">
        {/* The colour as stored, beside its code: the swatches above show
            colours as the board does (inverted on the dark one) */}
        <input
          type="color"
          value={value === null || value === 'transparent' ? '#ffffff' : value}
          onChange={(e) => pickOwn(e.target.value, true)}
          className="w-6 h-6 cursor-pointer border-0 p-0"
          aria-label={`${label}: pick any`}
          title={
            dark ? 'The colour as stored; the dark board shows it inverted' : 'Pick any colour'
          }
        />
        <CommitField
          value={value ?? ''}
          parse={parseColour}
          onCommit={(color) => pickOwn(color, false)}
          className="min-w-0 flex-1 text-xs border border-ui-border rounded px-1 py-0.5"
          placeholder={value === null ? 'Mixed' : '#hex'}
          aria-label={`${label} (hex)`}
          spellCheck={false}
        />
      </div>
    </div>
  );
}
