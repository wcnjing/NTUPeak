import type { ReactNode } from 'react';

interface RowProps {
  icon?: ReactNode;
  caption?: string;
  title: ReactNode;
  detail?: ReactNode;
  accessory?: ReactNode;
}

function RowBody({ icon, caption, title, detail, accessory }: RowProps) {
  return (
    <>
      {icon}
      <span className="txt">
        {caption && <span className="cap2">{caption}</span>}
        <span className="ttl">{title}</span>
        {detail && <small>{detail}</small>}
      </span>
      {accessory}
    </>
  );
}

/** Static row of a grouped list. */
export function Row(props: RowProps) {
  return <div className="r"><RowBody {...props} /></div>;
}

/** Selectable row (one of a radiogroup); shows a checkmark when selected. */
export function ChoiceRow({ selected, onSelect, check, ...props }: RowProps & {
  selected: boolean; onSelect: () => void; check: ReactNode;
}) {
  return (
    <button type="button" role="radio" aria-checked={selected} className="r r-btn" onClick={onSelect}>
      <RowBody {...props} accessory={<span className="chk">{selected ? check : null}</span>} />
    </button>
  );
}
