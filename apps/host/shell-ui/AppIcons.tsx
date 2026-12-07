import React from 'react'

export function AppIcon({
  appId,
  name,
  accentColor,
  size = 56,
}: {
  appId: string
  name: string
  accentColor?: string
  size?: number
}) {
  const radius = Math.round(size * 0.225)
  const commonStyle: React.CSSProperties = {
    flexShrink: 0,
    borderRadius: radius,
    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.12), inset 0 0 0 0.5px rgba(0,0,0,0.08)',
  }

  if (appId === 'media-ai-studio') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <defs>
          <linearGradient id="ic-media" x1="12" y1="4" x2="68" y2="78" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0EA5E9" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#3730A3" />
          </linearGradient>
        </defs>
        <rect width="80" height="80" rx="18" fill="url(#ic-media)" />
        <rect x="18" y="33" width="6.5" height="14" rx="3.25" fill="#FFFFFF" fillOpacity="0.88" />
        <rect x="28.5" y="21" width="6.5" height="38" rx="3.25" fill="#FFFFFF" />
        <rect x="39" y="27" width="6.5" height="26" rx="3.25" fill="#BAE6FD" />
        <rect x="49.5" y="17" width="6.5" height="46" rx="3.25" fill="#FFFFFF" />
        <rect x="60" y="30" width="6.5" height="20" rx="3.25" fill="#FFFFFF" fillOpacity="0.82" />
      </svg>
    )
  }

  if (appId === 'py-agent-studio') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <defs>
          <linearGradient id="ic-py" x1="10" y1="6" x2="72" y2="76" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="55%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#A21CAF" />
          </linearGradient>
        </defs>
        <rect width="80" height="80" rx="18" fill="url(#ic-py)" />
        <rect x="16" y="19" width="48" height="42" rx="9" fill="#0F172A" fillOpacity="0.34" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.5" />
        <path d="M25 33L33 40L25 47" stroke="#FFFFFF" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="37" y="45" width="16" height="4" rx="2" fill="#FDE68A" />
      </svg>
    )
  }

  if (appId === 'claude-desktop' || appId === 'claude-code') {
    const isCli = appId === 'claude-code'
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill={isCli ? '#1E1B18' : '#D97757'} />
        <g transform="translate(40 40)">
          {[0, 30, 60, 90, 120, 150].map((deg) => (
            <rect key={deg} x="-3" y="-22" width="6" height="44" rx="3" fill={isCli ? '#E58E6D' : '#FFF7ED'} transform={`rotate(${deg})`} />
          ))}
        </g>
        {isCli && <rect x="47" y="52" width="18" height="12" rx="4" fill="#FFF" fillOpacity="0.92" />}
        {isCli && <path d="M51 56L54 58L51 60M56 60H61" stroke="#1E1B18" strokeWidth="1.6" strokeLinecap="round" />}
      </svg>
    )
  }

  if (appId === 'openai-codex' || appId === 'chatgpt-desktop') {
    const isCodex = appId === 'openai-codex'
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill={isCodex ? '#0D9488' : '#111827'} />
        <circle cx="40" cy="40" r="17" stroke="#FFFFFF" strokeWidth="4.2" strokeDasharray="18 8" />
        <circle cx="40" cy="40" r="9" stroke="#FFFFFF" strokeOpacity="0.82" strokeWidth="3.2" />
      </svg>
    )
  }

  if (appId === 'cursor') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#111827" />
        <path d="M40 16L61 28V52L40 64L19 52V28L40 16Z" fill="#1F2937" stroke="#FFFFFF" strokeOpacity="0.25" strokeWidth="1.5" />
        <path d="M40 16L61 28L40 40L19 28L40 16Z" fill="#FFFFFF" fillOpacity="0.92" />
        <path d="M40 40L61 28V52L40 64V40Z" fill="#9CA3AF" fillOpacity="0.72" />
      </svg>
    )
  }

  if (appId === 'ollama') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#18181B" />
        <circle cx="40" cy="43" r="19" fill="#FFFFFF" />
        <rect x="26" y="17" width="8" height="16" rx="4" fill="#FFFFFF" />
        <rect x="46" y="17" width="8" height="16" rx="4" fill="#FFFFFF" />
        <circle cx="33.5" cy="40" r="2.6" fill="#18181B" />
        <circle cx="46.5" cy="40" r="2.6" fill="#18181B" />
        <ellipse cx="40" cy="48" rx="6.5" ry="4.5" fill="#E4E4E7" />
      </svg>
    )
  }

  if (appId === 'cherry-studio') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#FFE4E6" />
        <path d="M42 18C38 26 30 35 28 44M42 18C46 27 51 35 52 44" stroke="#16A34A" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="27" cy="49" r="11" fill="#E11D48" />
        <circle cx="52" cy="50" r="11" fill="#BE123C" />
      </svg>
    )
  }

  if (appId === 'vscode') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#0F172A" />
        <path d="M55 18L22 49L28 54L55 31V62L63 58V22L55 18Z" fill="#007ACC" />
        <path d="M55 62L22 31L28 26L55 49V62Z" fill="#38BDF8" />
      </svg>
    )
  }

  if (appId === 'raycast') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#18181B" />
        <path d="M22 44L36 58M29 37L43 51M38 22L58 42L47 53L27 33L38 22Z" stroke="#FF6363" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  if (appId === 'figma') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#1E1E1E" />
        <path d="M28 19H40V33H28A7 7 0 0 1 28 19Z" fill="#F24E1E" />
        <path d="M40 19H49A7 7 0 0 1 49 33H40V19Z" fill="#FF7262" />
        <path d="M28 33H40V47H28A7 7 0 0 1 28 33Z" fill="#A259FF" />
        <circle cx="47" cy="40" r="7" fill="#1ABCFE" />
        <path d="M28 47H40V54A7 7 0 1 1 28 47Z" fill="#0ACF83" />
      </svg>
    )
  }

  if (appId === 'docker-desktop') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#1D63ED" />
        <rect x="24" y="29" width="8" height="7" rx="1.5" fill="#FFFFFF" />
        <rect x="34" y="29" width="8" height="7" rx="1.5" fill="#FFFFFF" />
        <rect x="34" y="20" width="8" height="7" rx="1.5" fill="#FFFFFF" />
        <rect x="44" y="29" width="8" height="7" rx="1.5" fill="#FFFFFF" />
        <path d="M18 40H61C60 52 50 58 37 58C24 58 18 50 18 40Z" fill="#FFFFFF" />
      </svg>
    )
  }

  if (appId === 'obsidian') {
    return (
      <svg width={size} height={size} viewBox="0 0 80 80" fill="none" style={commonStyle}>
        <rect width="80" height="80" rx="18" fill="#2E1065" />
        <path d="M43 16L60 33L51 62L28 57L21 37L43 16Z" fill="#7C3AED" />
        <path d="M43 16L60 33L39 43L43 16Z" fill="#C4B5FD" />
        <path d="M39 43L51 62L28 57L39 43Z" fill="#A78BFA" />
      </svg>
    )
  }

  const bg = accentColor ?? '#007AFF'
  const letter = (name || appId).slice(0, 1).toUpperCase()
  return (
    <div
      style={{
        ...commonStyle,
        width: size,
        height: size,
        background: `linear-gradient(145deg, ${bg}, #0F172A)`,
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.round(size * 0.42),
        fontWeight: 700,
      }}
    >
      {letter}
    </div>
  )
}

export function HeroStageArtwork({ variant = 'blue' }: { variant?: 'blue' | 'claude' }) {
  if (variant === 'claude') {
    return (
      <svg className="hero-stage-art" viewBox="0 0 580 310" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <radialGradient id="h-cl" cx="55%" cy="48%" r="65%">
            <stop offset="0%" stopColor="#EA580C" />
            <stop offset="55%" stopColor="#9A3412" />
            <stop offset="100%" stopColor="#431407" />
          </radialGradient>
        </defs>
        <rect width="580" height="310" fill="url(#h-cl)" />
        <g transform="translate(215, 76)">
          <rect width="150" height="150" rx="34" fill="#D97757" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="2" />
          <g transform="translate(75 75)">
            {[0, 30, 60, 90, 120, 150].map((deg) => (
              <rect key={deg} x="-5" y="-42" width="10" height="84" rx="5" fill="#FFF7ED" transform={`rotate(${deg})`} />
            ))}
          </g>
        </g>
      </svg>
    )
  }

  return (
    <svg className="hero-stage-art" viewBox="0 0 580 310" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <radialGradient id="h-bl" cx="54%" cy="46%" r="68%">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="58%" stopColor="#0931A6" />
          <stop offset="100%" stopColor="#031559" />
        </radialGradient>
      </defs>
      <rect width="580" height="310" fill="url(#h-bl)" />
      <g transform="translate(216, 76) rotate(-4 75 75)">
        <rect x="6" y="10" width="144" height="144" rx="34" fill="#000000" fillOpacity="0.28" />
        <rect width="144" height="144" rx="34" fill="#1D63ED" stroke="#93C5FD" strokeOpacity="0.4" strokeWidth="1.5" />
        <path d="M72 34L38 106" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" />
        <path d="M72 34L106 106" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" />
        <path d="M32 88H112" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" />
      </g>
      <circle cx="290" cy="154" r="30" fill="#93C5FD" fillOpacity="0.48" />
      <path d="M282 141L305 154L282 167V141Z" fill="#FFFFFF" />
    </svg>
  )
}

export function CategoryBannerGraphic({ kind }: { kind: 'code' | 'studio' | 'agents' }) {
  if (kind === 'code') {
    return (
      <svg className="story-wide-svg" viewBox="0 0 460 220" preserveAspectRatio="xMidYMid slice" fill="none">
        <rect width="460" height="220" fill="#0A1436" />
        <g transform="rotate(-12 100 100)">
          <rect x="18" y="28" width="96" height="24" rx="12" fill="#E89A8C" />
          <rect x="34" y="68" width="22" height="90" rx="11" fill="#F9B872" />
          <circle cx="108" cy="108" r="24" fill="#4E95E8" />
        </g>
        <path d="M174 80L116 112L174 146" stroke="#EA7066" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M242 36L200 184" stroke="#62B694" strokeWidth="22" strokeLinecap="round" />
        <path d="M286 78L348 112L286 146" stroke="#3E8DF2" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M372 32C402 44 402 90 384 106C404 118 408 168 372 184" stroke="#9AA0A6" strokeWidth="20" strokeLinecap="round" />
        <circle cx="426" cy="166" r="18" fill="#4696EC" />
      </svg>
    )
  }

  if (kind === 'agents') {
    return (
      <svg className="story-wide-svg" viewBox="0 0 460 220" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <linearGradient id="cb-ag" x1="0" y1="0" x2="460" y2="220" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="55%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#7C3AED" />
          </linearGradient>
        </defs>
        <rect width="460" height="220" fill="url(#cb-ag)" />
        <circle cx="380" cy="40" r="110" fill="#EC4899" fillOpacity="0.24" />
        <rect x="44" y="34" width="372" height="152" rx="14" fill="#0F172A" fillOpacity="0.82" stroke="#FFFFFF" strokeOpacity="0.2" />
        <rect x="68" y="60" width="134" height="14" rx="7" fill="#60A5FA" />
        <rect x="68" y="88" width="290" height="10" rx="5" fill="#E2E8F0" fillOpacity="0.65" />
        <rect x="68" y="108" width="240" height="10" rx="5" fill="#E2E8F0" fillOpacity="0.45" />
        <rect x="68" y="138" width="108" height="28" rx="8" fill="#007AFF" />
        <rect x="188" y="138" width="108" height="28" rx="8" fill="#34D399" fillOpacity="0.85" />
      </svg>
    )
  }

  return (
    <svg className="story-wide-svg" viewBox="0 0 460 220" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <linearGradient id="cb-st" x1="0" y1="0" x2="460" y2="220" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <rect width="460" height="220" fill="url(#cb-st)" />
      <rect x="40" y="32" width="380" height="156" rx="14" fill="#0B132B" fillOpacity="0.72" stroke="#FFFFFF" strokeOpacity="0.2" />
      {[36, 62, 44, 78, 52, 86, 40, 70, 58, 82, 46, 68, 38].map((h, i) => (
        <rect
          key={i}
          x={70 + i * 24}
          y={112 - h / 2}
          width="11"
          height={h}
          rx="5.5"
          fill={i % 3 === 0 ? '#38BDF8' : '#FFFFFF'}
          fillOpacity={i % 3 === 0 ? 1 : 0.85}
        />
      ))}
    </svg>
  )
}
