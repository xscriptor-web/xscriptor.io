"use client";

import type { CSSProperties } from "react";
import type { XIconProps } from "./icons.types";

export default function ArticleIcon({
  size = 16,
  color = "currentColor",
  title = "Article",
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
      <path d="M6 2.5 H14 L18.5 7 V21.5 H6 Z" />
      <path d="M14 2.5 V7 H18.5" />
      <path d="M9 11 H15" />
      <path d="M9 14.5 H15" />
      <path d="M9 18 H13" />
    </svg>
  );
}
