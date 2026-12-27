import { CANVAS_STYLES, type CanvasStyle } from '../../editor/canvasStyle';
import Select from '../ui/Select';

/** How people outside the project see its map: they have no look of their own to go by. */
export default function LookSelect({
  value,
  onChange,
}: {
  value: CanvasStyle;
  onChange: (look: CanvasStyle) => void;
}) {
  return (
    <Select
      label="Look for visitors"
      className="w-auto"
      value={value}
      options={CANVAS_STYLES.map((s) => ({ value: s.id, label: `${s.name} look` }))}
      onChange={onChange}
    />
  );
}
