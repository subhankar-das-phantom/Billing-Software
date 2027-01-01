import { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Horizontal Scroll Strip with Dynamic Overflow Detection (ResizeObserver on
 * both container and content width), Edge Gradient Fades, and Clickable Chevrons.
 */
export default function ScrollAffordanceContainer({
  children,
  className = '',
  innerClassName = ''
}) {
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    const contentEl = contentRef.current;
    if (!el) return;
    updateScrollState();

    const onScroll = () => updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });

    let ro;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateScrollState);
      ro.observe(el);
      if (contentEl) ro.observe(contentEl);
    }
    window.addEventListener('resize', updateScrollState);

    return () => {
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateScrollState);
      if (ro) ro.disconnect();
    };
  }, [updateScrollState, children]);

  const scrollByAmount = (delta) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div className={`relative ${className}`}>
      {canScrollLeft && (
        <>
          <div
            className="pointer-events-none absolute left-0 top-0 bottom-0 w-10 z-10 bg-gradient-to-r from-slate-950/90 to-transparent"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => scrollByAmount(-180)}
            aria-label="Scroll left"
            className="absolute left-1 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-slate-800/95 hover:bg-slate-700 text-slate-200 border border-slate-700 shadow-md"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </>
      )}

      <div ref={scrollRef} className="overflow-x-auto no-scrollbar">
        <div ref={contentRef} className={`w-max min-w-full ${innerClassName}`}>
          {children}
        </div>
      </div>

      {canScrollRight && (
        <>
          <div
            className="pointer-events-none absolute right-0 top-0 bottom-0 w-10 z-10 bg-gradient-to-l from-slate-950/90 to-transparent"
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => scrollByAmount(180)}
            aria-label="Scroll right"
            className="absolute right-1 top-1/2 -translate-y-1/2 z-20 p-1.5 rounded-full bg-slate-800/95 hover:bg-slate-700 text-slate-200 border border-slate-700 shadow-md"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
}
