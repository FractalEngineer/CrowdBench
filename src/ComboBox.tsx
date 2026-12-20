import { useId, useState, useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
type Option = { id: string; label: string };
export function ComboBox({
  name,
  label,
  value,
  options,
  onChange,
  required = false,
  fixed = false,
  readOnly = false,
  decimal = false,
  format = (x) => x,
  placeholder,
}: {
  name?: string;
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  required?: boolean;
  fixed?: boolean;
  readOnly?: boolean;
  decimal?: boolean;
  format?: (value: string) => string;
  placeholder?: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [query, search] = useState<string | null>(null),
    [active, focus] = useState(-1);
  const open = query !== null && !readOnly;
  const normalize = (s: string) => {
    const text = s.toLowerCase().replace(/[\s_-]/g, "");
    return decimal ? text.replaceAll(",", "") : text;
  };
  const filtered = options.filter((o) =>
    normalize(o.label).includes(normalize(query ?? "")),
  );
  const selected = options.find((o) => o.id === value);
  function choose(o: Option) {
    onChange(o.id);
    search(null);
    focus(-1);
  }
  useEffect(() => {
    if (open && active >= 0)
      document
        .getElementById(id + "-" + active)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);
  const props = {
    role: "combobox",
    "aria-label": label,
    "aria-expanded": open,
    "aria-autocomplete": "list" as const,
    "aria-controls": open ? id : undefined,
    "aria-activedescendant":
      open && active >= 0 ? id + "-" + active : undefined,
    name: fixed ? undefined : name,
    autoComplete: "off",
    placeholder,
    readOnly,
    required,
    inputMode: decimal ? ("decimal" as const) : undefined,
    value: fixed ? (open && query ? query : (selected?.label ?? "")) : value,
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!readOnly) {
        search("");
        focus(-1);
        e.target.select();
      }
    },
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      search(e.target.value);
      focus(-1);
      if (!fixed) onChange(e.target.value);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (readOnly) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!open) search("");
        focus(
          e.key === "ArrowDown"
            ? Math.min(active + 1, filtered.length - 1)
            : active <= 0
              ? filtered.length - 1
              : active - 1,
        );
      }
      if (e.key === "Escape") search(null);
      if (e.key === "Enter" && open && (name !== "notes" || active >= 0)) {
        e.preventDefault();
        const option = filtered[active] ?? filtered[0];
        if (option) choose(option);
        else search(null);
      }
    },
  };
  return (
    <div
      className="combobox"
      ref={root}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        if (fixed && query && filtered.length === 1) onChange(filtered[0].id);
        if (!fixed && !readOnly && format(value) !== value)
          onChange(format(value));
        search(null);
        focus(-1);
      }}
    >
      {fixed && name && <input type="hidden" name={name} value={value} />}
      {name === "notes" ? (
        <textarea rows={2} {...props} />
      ) : (
        <input {...props} />
      )}
      {!readOnly && (
        <button
          className="combobox-arrow"
          type="button"
          tabIndex={-1}
          aria-label={label + " options"}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            root.current
              ?.querySelector<HTMLElement>("[role=combobox]")
              ?.focus();
            search(open ? null : "");
            focus(-1);
          }}
        >
          <ChevronDown size={15} />
        </button>
      )}
      {open && (
        <div
          className="combobox-list"
          id={id}
          role="listbox"
          aria-label={label + " choices"}
        >
          {filtered.map((o, i) => (
            <div
              key={o.id}
              id={id + "-" + i}
              role="option"
              aria-selected={value === o.id}
              className={i === active ? "combobox-active" : ""}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => focus(i)}
              onClick={() => choose(o)}
            >
              {o.label}
            </div>
          ))}
          {!filtered.length && (
            <div className="combobox-empty">
              {fixed ? "No matches" : query ? "New value" : "No saved values"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
