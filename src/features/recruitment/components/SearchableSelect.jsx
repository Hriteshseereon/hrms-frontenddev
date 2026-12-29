// A dropdown with a search box, for the long lists of the public apply forms. It is drawn inside the page (no portal),
// so it keeps the form's theme colour and stays light whatever the workspace theme is.
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Rows drawn at once; a state can have thousands of cities. */
const SHOWN = 100;

/** Lowercase without accents, so "baleshwar" finds "Bāleshwar". */
const plain = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** `options` are { value, label }; choosing "Clear selection" gives "". */
export default function SearchableSelect({
  id,
  label,
  placeholder,
  value,
  options,
  onChange,
  disabled,
  invalid,
  className,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const button = useRef(null);
  const list = useRef(null);

  const wanted = plain(query.trim());
  // Names that start with the typed letters come first.
  const starts = [];
  const contains = [];
  if (open)
    for (const o of options) {
      const at = plain(o.label).indexOf(wanted);
      if (at === 0) starts.push(o);
      else if (at > 0) contains.push(o);
    }
  const found = [...starts, ...contains];
  const rows = [
    ...(value && !wanted ? [{ value: "", label: "Clear selection" }] : []),
    ...found.slice(0, SHOWN),
  ];

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const show = () => {
    setQuery("");
    setActive(0);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const choose = (o) => {
    onChange(o.value);
    close();
  };
  const keys = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => Math.max(0, Math.min(rows.length - 1, i + step)));
    } else if (e.key === "Enter") {
      e.preventDefault(); // Enter must not submit the application.
      if (rows[active]) choose(rows[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  return (
    <div
      className="relative min-w-0"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <button
        ref={button}
        id={id}
        type="button"
        className={cn(
          className,
          "flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60",
        )}
        aria-label={`${label}: ${options.find((o) => o.value === value)?.label ?? "not chosen"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
      >
        <span className={cn("truncate", !value && "text-[#70757a]")}>
          {options.find((o) => o.value === value)?.label ?? placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[#70757a]" />
      </button>

      {open && (
        <div className="absolute top-full right-0 left-0 z-20 mt-1 overflow-hidden rounded-md border border-[#cdd4df] bg-white text-sm shadow-lg">
          <input
            autoFocus
            className="block w-full border-0 border-b border-[#e3e7ee] bg-white px-3 py-2 text-base outline-none focus:ring-0 sm:text-sm"
            placeholder={`Search ${label.toLowerCase()}`}
            aria-label={`Search ${label.toLowerCase()}`}
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={keys}
          />
          <ul
            ref={list}
            role="listbox"
            aria-label={label}
            className="max-h-60 overflow-y-auto py-1"
          >
            {rows.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                className={cn(
                  "cursor-pointer px-3 py-2 break-words",
                  i === active && "bg-[#f1f4f8]",
                  o.value === value && "font-semibold text-[var(--t)]",
                  !o.value && "text-[#70757a]",
                )}
                onMouseEnter={() => setActive(i)}
                // Keeps the focus in the search box, so the list is still there for the click.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(o)}
              >
                {o.label}
              </li>
            ))}
          </ul>
          {!found.length && <p className="px-3 py-2 text-[#70757a]">No match found</p>}
          {found.length > SHOWN && (
            <p className="border-t border-[#e3e7ee] px-3 py-2 text-xs text-[#70757a]">
              Type to see more results
            </p>
          )}
        </div>
      )}
    </div>
  );
}
