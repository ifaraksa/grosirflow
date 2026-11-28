"use client";

import { useMemo } from "react";
import { buildCode128SvgRects } from "@/core/barcode";

export function BarcodeSvg({
  value,
  height = 48,
  className = "",
}: {
  value: string;
  height?: number;
  className?: string;
}) {
  const encoded = useMemo(() => {
    try {
      return buildCode128SvgRects(value, 8);
    } catch {
      return null;
    }
  }, [value]);

  if (!encoded) {
    return (
      <div className="text-xs text-rose-600 font-mono">
        Barcode tidak valid: {value}
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${encoded.viewBoxWidth} ${height}`}
      className={`w-full h-auto max-h-16 ${className}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode ${value}`}
    >
      <rect width={encoded.viewBoxWidth} height={height} fill="#ffffff" />
      {encoded.rects.map((r, idx) => (
        <rect
          key={idx}
          x={r.x}
          y={0}
          width={r.width}
          height={height}
          fill="#0f172a"
        />
      ))}
    </svg>
  );
}
