import { Search } from "lucide-react";

/** Search box, with room for filters next to it. */
export default function SearchBar({ value, onChange, placeholder, children }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-80">
        <Search size={16} aria-hidden="true" className="absolute top-2.5 left-2.5 text-muted" />
        <input
          type="search"
          className="input pl-8"
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {children}
    </div>
  );
}
