import React from 'react'

export function AppIcon({
  appId,
  name,
  accentColor,
  size = 60,
}: {
  appId: string
  name: string
  accentColor?: string
  size?: number
}) {
  const radius = Math.round(size * 0.22)

  if (appId === 'media-ai-studio') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={{ flexShrink: 0 }}>
        <defs>
          <linearGradient id="media-grad" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#4F46E5" />
          </linearGradient>
        </defs>
        <rect width="80" height="80" rx="18" fill="url(#media-grad)" />
        <rect x="20" y="34" width="6" height="14" rx="3" fill="white" fillOpacity="0.9" />
        <rect x="30" y="22" width="6" height="36" rx="3" fill="white" />
        <rect x="40" y="28" width="6" height="24" rx="3" fill="#93C5FD" />
        <rect x="50" y="18" width="6" height="44" rx="3" fill="white" />
        <circle cx="62" cy="22" r="5" fill="#34D399" />
      </svg>
    )
  }

  if (appId === 'py-agent-studio') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={{ flexShrink: 0 }}>
        <defs>
          <linearGradient id="py-grad" x1="0" y1="0" x2="80" y2="80" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#EC4899" />
          </linearGradient>
        </defs>
        <rect width="80" height="80" rx="18" fill="url(#py-grad)" />
        <path
          d="M27 28L17 40L27 52"
          stroke="white"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M53 28L63 40L53 52"
          stroke="white"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M44 23L36 57" stroke="#FDE68A" strokeWidth="5" strokeLinecap="round" />
      </svg>
    )
  }

  const bg = accentColor ?? '#0f172a'
  const letter = (name || appId).slice(0, 1).toUpperCase()
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `linear-gradient(135deg, ${bg}, #334155)`,
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.round(size * 0.42),
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      {letter}
    </div>
  )
}
