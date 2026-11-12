import { useId } from "react";
export function WorkspaceTabs({
  items,
  value,
  onChange,
  label,
}: {
  items: { id: string; label: string; count?: number }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const group = useId();
  return (
    <div role="tablist" aria-label={label} className="engineering-tabs">
      {items.map((item, index) => (
        <button
          key={item.id}
          id={`${group}-${item.id}`}
          role="tab"
          aria-selected={value === item.id}
          tabIndex={value === item.id ? 0 : -1}
          onClick={() => onChange(item.id)}
          onKeyDown={(event) => {
            let next = index;
            if (event.key === "ArrowRight") next = (index + 1) % items.length;
            else if (event.key === "ArrowLeft")
              next = (index - 1 + items.length) % items.length;
            else if (event.key === "Home") next = 0;
            else if (event.key === "End") next = items.length - 1;
            else return;
            event.preventDefault();
            onChange(items[next].id);
            event.currentTarget.parentElement
              ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
              [next]?.focus();
          }}
        >
          {item.label}
          {item.count !== undefined && (
            <span className="engineering-tab-count">{item.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
