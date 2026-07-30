import { HTMLAttributes } from "react";

/**
 * Scroll container for ordinary pages. The app shell (`main` in App.tsx) no
 * longer scrolls, so PlanDetail can hand its full height to the schedule grid;
 * every other page opts back into scrolling — and into the page padding — by
 * wrapping its content here.
 */
export function PageScroll({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`min-h-0 flex-1 overflow-auto px-5 pb-10 pt-[18px] ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
