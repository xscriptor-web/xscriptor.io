"use client";

import type { CSSProperties } from "react";
import type { XIconProps } from "./icons.types";

export default function ShieldIcon({
  size = 16,
  color = "currentColor",
  title = "Security",
  style,
  ...props
}: XIconProps) {
  const iconStyle: CSSProperties = {
    color,
    display: "inline-block",
    verticalAlign: "middle",
    ...style,
  };

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={title}
      style={iconStyle}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12 2.5 L19 5.5 V11.4 C19 15.7 16.2 19.3 12 21.5 C7.8 19.3 5 15.7 5 11.4 V5.5 Z" />
      <path d="M8.8 11.8 L11.1 14.1 L15.3 9.7" />
    </svg>
  );
}
