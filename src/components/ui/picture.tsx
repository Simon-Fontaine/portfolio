import { useEffect, useRef, useState } from "react";

import { cn } from "../../lib/cn.ts";

/**
 * An image that keeps its place: its size is known before it loads, and if it
 * cannot load (offline, say) a plain panel with its description stands in.
 */
export function Picture({
  src,
  alt,
  width,
  height,
  missing,
  priority = false,
  className,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  missing: string;
  priority?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState<string>();
  const image = useRef<HTMLImageElement>(null);

  // An image can fail before React is listening.
  useEffect(() => {
    const element = image.current;
    if (element?.complete && element.naturalWidth === 0) setFailed(src);
  }, [src]);

  const shape = cn("h-auto w-full bg-fill", className);
  const aspectRatio = `${width} / ${height}`;

  if (failed === src)
    return (
      <div
        style={{ aspectRatio }}
        className={cn(
          shape,
          "grid place-content-center gap-1 p-4 text-center text-meta text-ink-2",
        )}
      >
        <span>{missing}</span>
        <span className="sr-only">{alt}</span>
      </div>
    );

  return (
    <img
      ref={image}
      src={src}
      alt={alt}
      width={width}
      height={height}
      style={{ aspectRatio }}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      onError={() => setFailed(src)}
      className={shape}
    />
  );
}
