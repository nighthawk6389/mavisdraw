import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import IconButton from './IconButton';

/** The ✕ that closes a panel, dialog or popover: one look, a name to say what it closes. */
export function CloseButton({
  label = 'Close',
  onClick,
  className = '',
}: {
  label?: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <IconButton
      label={label}
      icon={X}
      onClick={onClick}
      data-tip-align="end"
      className={`size-7 ${className}`}
    />
  );
}

/**
 * The top of a side panel: its title (and a count or a word about it), what
 * it offers there, and a close button.
 */
export function PanelHeader({
  title,
  meta,
  actions,
  onClose,
  closeLabel,
}: {
  title: ReactNode;
  /** After the title, quieter: "3 open", "(12)" */
  meta?: ReactNode;
  actions?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
}) {
  return (
    <div className="ui-panel-head">
      <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold text-ui-fg">
        {title}
        {meta != null && <span className="ml-1.5 font-normal text-ui-subtle">{meta}</span>}
      </h3>
      {actions}
      {onClose && <CloseButton label={closeLabel} onClick={onClose} />}
    </div>
  );
}

/**
 * The title of an inspector (style, component, portal) or of a part of one:
 * the small label the panels share, with room on the right for actions.
 */
export function SectionTitle({
  children,
  actions,
  as: Heading = 'h3',
}: {
  children: ReactNode;
  actions?: ReactNode;
  as?: 'h3' | 'h4';
}) {
  return (
    <div className="flex min-h-6 items-center justify-between gap-2">
      <Heading className="ui-label">{children}</Heading>
      {actions}
    </div>
  );
}

/** A control with its name above it, in an inspector. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-ui-subtle">{label}</span>
      {children}
    </label>
  );
}
