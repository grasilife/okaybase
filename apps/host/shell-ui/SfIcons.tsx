import React from 'react'

interface IconProps {
  size?: number
  className?: string
}

export function StarIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <path
        d="M10 2.5L12.18 7.05L17.15 7.72L13.52 11.18L14.42 16.12L10 13.73L5.58 16.12L6.48 11.18L2.85 7.72L7.82 7.05L10 2.5Z"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PaintbrushIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <path
        d="M14.8 3.2C15.5 2.5 16.6 2.5 17.2 3.2C17.8 3.8 17.8 4.9 17.1 5.6L9.4 13.3L7.1 11L14.8 3.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M7.1 11C5.4 11.2 4.3 12.5 4.2 14.1C4.1 15.1 3.4 16 2.5 16.5C3.9 17.2 6.2 17.3 7.8 16C8.8 15.2 9.3 14.2 9.4 13.3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PaperplaneIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <path
        d="M17.2 2.8L2.8 9.2L8.7 11.3L10.8 17.2L17.2 2.8Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M8.7 11.3L17.2 2.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function RocketIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <path
        d="M11.8 3.2C14.2 3.2 16.6 4.4 17 6.8C15.2 9.6 12.6 12.2 9.6 14L6 10.4C7.8 7.4 9.8 5 11.8 3.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="12.5" cy="7.5" r="1.2" fill="currentColor" />
      <path d="M6.4 10L3.5 10.5L5.8 12.8M10 13.6L9.5 16.5L7.2 14.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.2 15.8L6.2 13.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function HammerIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <path
        d="M11.6 4.2L15.8 8.4L13.6 10.6L9.4 6.4L11.6 4.2Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M10.5 7.5L3.6 14.4C3 15 3 16 3.6 16.6C4.2 17.2 5.2 17.2 5.8 16.6L12.7 9.7"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path d="M13.8 2.9L17.1 6.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export function CategoriesGridIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <rect x="3" y="3" width="5.8" height="5.8" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
      <rect x="11.2" y="3" width="5.8" height="5.8" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
      <rect x="3" y="11.2" width="5.8" height="5.8" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
      <rect x="11.2" y="11.2" width="5.8" height="5.8" rx="1.6" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

export function UpdateTrayIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <rect x="3.2" y="4.5" width="13.6" height="12.5" rx="3" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 2.5V11.8M10 11.8L7.2 9M10 11.8L12.8 9" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function SearchIcon({ size = 13, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <circle cx="8.8" cy="8.8" r="5.6" stroke="currentColor" strokeWidth="1.75" />
      <path d="M13 13L17 17" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

export function ChevronLeftIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <path d="M12.5 4.8L7.2 10L12.5 15.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function ShareIcon({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <path d="M10 3V12.2M10 3L6.8 6.2M10 3L13.2 6.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.2 8.2H5C4 8.2 3.2 9 3.2 10V15.5C3.2 16.5 4 17.3 5 17.3H15C16 17.3 16.8 16.5 16.8 15.5V10C16.8 9 16 8.2 15 8.2H13.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function XCircleIcon({ size = 14, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <circle cx="10" cy="10" r="7.5" fill="currentColor" fillOpacity="0.22" />
      <path d="M7.5 7.5L12.5 12.5M12.5 7.5L7.5 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function CheckCircleIcon({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className}>
      <circle cx="10" cy="10" r="8" fill="#007AFF" fillOpacity="0.12" />
      <path d="M6.8 10.2L9 12.4L13.5 7.8" stroke="#007AFF" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function CategorySymbol({ kind }: { kind: string }) {
  switch (kind) {
    case 'agents':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <path d="M14 3L16.7 10.3L24 13L16.7 15.7L14 23L11.3 15.7L4 13L11.3 10.3L14 3Z" fill="#7C3AED" />
        </svg>
      )
    case 'devtools':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <path d="M7 21L20 8M9.5 6.5L6.5 9.5L18.5 21.5L21.5 18.5L9.5 6.5Z" stroke="#2563EB" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="20" cy="8" r="3" fill="#60A5FA" />
        </svg>
      )
    case 'create':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <rect x="4" y="5" width="20" height="18" rx="4" fill="#F59E0B" />
          <path d="M11.5 10L18.5 14L11.5 18V10Z" fill="#FFFFFF" />
        </svg>
      )
    case 'utilities':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <path d="M23 5L5 13L12.5 15.8L15.2 23.2L23 5Z" fill="#007AFF" />
        </svg>
      )
    case 'llm':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <rect x="6" y="6" width="16" height="16" rx="4" fill="#10B981" />
          <circle cx="14" cy="14" r="4" fill="#FFFFFF" />
        </svg>
      )
    case 'notes':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <rect x="6" y="4" width="16" height="20" rx="3" fill="#6366F1" />
          <path d="M10 10H18M10 14H18M10 18H15" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    case 'design':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <circle cx="11" cy="12" r="6" fill="#EF4444" fillOpacity="0.85" />
          <circle cx="17" cy="16" r="6" fill="#3B82F6" fillOpacity="0.85" />
        </svg>
      )
    case 'cli':
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <rect x="4" y="5" width="20" height="18" rx="4" fill="#334155" />
          <path d="M9 11L13 14L9 17M14.5 17H19" stroke="#34D399" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    default:
      return (
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none">
          <circle cx="14" cy="14" r="10" fill="#007AFF" />
          <path d="M14 8L9 19M14 8L19 19M10.5 16H17.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
  }
}
