import { useEffect, useRef, type ReactNode } from "react";
import { MagnifyingGlass } from "@phosphor-icons/react";

/**
 * The one section header every tab renders (Figma 2221:6389).
 *
 * Feed, Match, Trade and Buzz each grew their own header box, so the title row
 * measured a different height on every tab and the search button only existed
 * on Match. The design pins all four to the same geometry: a 64px box with
 * 16px padding, a 24px brand-green glyph, a 16/24 semibold title, and a 32px
 * search button on the trailing edge.
 */
const HEADER_SURFACE = "#0b151f";

export const PAGE_HEADER_ICON_CLASS = "text-[#00E676]";

export const PageHeader = ({
  icon,
  title,
  titleAdornment,
  searchOpen,
  onToggleSearch,
  searchLabel = "Search",
}: {
  /** 24px glyph, already coloured with `PAGE_HEADER_ICON_CLASS`. */
  icon: ReactNode;
  title: string;
  /** Optional pill rendered after the title (e.g. Buzz's BETA badge). */
  titleAdornment?: ReactNode;
  /** Omit both search props to render the header without a search button. */
  searchOpen?: boolean;
  onToggleSearch?: () => void;
  searchLabel?: string;
}) => (
  <div
    className="flex h-16 items-center justify-between p-4"
    style={{ background: HEADER_SURFACE }}
  >
    <div className="flex min-w-0 items-center gap-[10px]">
      <span className="flex size-6 shrink-0 items-center justify-center">{icon}</span>
      <h1 className="truncate font-oxanium text-[16px] font-semibold leading-6 text-[#F1F9FF]">
        {title}
      </h1>
      {titleAdornment}
    </div>
    {onToggleSearch && (
      <button
        type="button"
        onClick={onToggleSearch}
        aria-label={searchLabel}
        aria-expanded={searchOpen}
        // 32px is the design's box; the ::before slop lifts the tap target to 44px.
        className="relative flex size-8 shrink-0 items-center justify-center rounded-[8px] transition-colors before:absolute before:-inset-[6px] before:content-['']"
        style={
          searchOpen
            ? {
                background: "rgba(0,230,118,0.1)",
                border: "1px solid rgba(0,230,118,0.5)",
              }
            : {
                background: "rgba(241,249,255,0.07)",
                border: "1px solid rgba(241,249,255,0.2)",
              }
        }
      >
        <MagnifyingGlass
          size={15}
          weight="regular"
          // The glyph is Text Secondary at rest (Figma 2221:6686), not white.
          style={{ color: searchOpen ? "#00e676" : "#9FBAD4" }}
        />
      </button>
    )}
  </div>
);

/**
 * The expanding search field that pairs with `PageHeader`. Rendered only while
 * open, and focused on mount so the keyboard comes up with the field.
 */
export const PageSearchBar = ({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // A tick of delay: iOS ignores focus() called in the same frame as the mount.
    const id = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(id);
  }, []);

  return (
    // Opaque, so that pinned above scrolling cards the field keeps its contrast: the green wash
    // is laid over the page surface instead of over whatever happens to be scrolling beneath.
    <div className="bg-[#071019] px-4 pb-2">
      <div
        className="flex h-12 items-center gap-[10px] rounded-[8px] px-3"
        style={{
          background: "linear-gradient(rgba(0,230,118,0.1), rgba(0,230,118,0.1)), #071019",
          border: "0.5px solid rgba(0,230,118,0.5)",
        }}
      >
        <MagnifyingGlass size={14} weight="regular" style={{ color: "#00e676" }} />
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-transparent font-oxanium text-[14px] font-normal leading-[22px] text-[#f1f9ff] outline-none placeholder:text-[#9fbad4]"
        />
      </div>
    </div>
  );
};
