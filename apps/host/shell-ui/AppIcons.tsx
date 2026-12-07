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
          <linearGradient id="icon-media-bg" x1="12" y1="4" x2="68" y2="78" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0EA5E9" />
            <stop offset="52%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#3730A3" />
          </linearGradient>
          <linearGradient id="icon-media-shine" x1="40" y1="0" x2="40" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="80" height="80" rx="18" fill="url(#icon-media-bg)" />
        <rect width="80" height="80" rx="18" fill="url(#icon-media-shine)" />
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
          <linearGradient id="icon-py-bg" x1="10" y1="6" x2="72" y2="76" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="55%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#A21CAF" />
          </linearGradient>
          <linearGradient id="icon-py-shine" x1="40" y1="0" x2="40" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect width="80" height="80" rx="18" fill="url(#icon-py-bg)" />
        <rect width="80" height="80" rx="18" fill="url(#icon-py-shine)" />
        <rect x="16" y="19" width="48" height="42" rx="9" fill="#0F172A" fillOpacity="0.34" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.5" />
        <path d="M25 33L33 40L25 47" stroke="#FFFFFF" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="37" y="45" width="16" height="4" rx="2" fill="#FDE68A" />
        <circle cx="24" cy="26" r="2" fill="#FFFFFF" fillOpacity="0.6" />
        <circle cx="30" cy="26" r="2" fill="#FFFFFF" fillOpacity="0.6" />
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
        background: `linear-gradient(145deg, ${bg}, #1E293B)`,
        color: '#fff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.round(size * 0.44),
        fontWeight: 600,
      }}
    >
      {letter}
    </div>
  )
}

export function StoryArtwork({ appId }: { appId: string }) {
  if (appId === 'py-agent-studio') {
    return (
      <svg className="story-art" viewBox="0 0 460 320" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <linearGradient id="story-py-bg" x1="0" y1="0" x2="460" y2="320" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1E1B4B" />
            <stop offset="50%" stopColor="#4338CA" />
            <stop offset="100%" stopColor="#7E22CE" />
          </linearGradient>
        </defs>
        <rect width="460" height="320" fill="url(#story-py-bg)" />
        <circle cx="370" cy="70" r="130" fill="#EC4899" fillOpacity="0.22" />
        <circle cx="90" cy="250" r="110" fill="#38BDF8" fillOpacity="0.14" />
        <g opacity="0.92" transform="translate(208, 106) scale(0.86)">
          <rect width="248" height="156" rx="12" fill="#0B1120" fillOpacity="0.72" stroke="#FFFFFF" strokeOpacity="0.16" />
          <circle cx="16" cy="14" r="3.5" fill="#FF5F57" />
          <circle cx="27" cy="14" r="3.5" fill="#FEBC2E" />
          <circle cx="38" cy="14" r="3.5" fill="#28C840" />
          <rect x="18" y="34" width="94" height="7" rx="3.5" fill="#818CF8" fillOpacity="0.85" />
          <rect x="18" y="49" width="136" height="7" rx="3.5" fill="#E2E8F0" fillOpacity="0.4" />
          <rect x="18" y="64" width="112" height="7" rx="3.5" fill="#34D399" fillOpacity="0.75" />
          <rect x="18" y="96" width="22" height="36" rx="4" fill="#60A5FA" />
          <rect x="48" y="84" width="22" height="48" rx="4" fill="#818CF8" />
          <rect x="78" y="76" width="22" height="56" rx="4" fill="#A78BFA" />
          <rect x="108" y="64" width="22" height="68" rx="4" fill="#F472B6" />
          <rect x="138" y="72" width="22" height="60" rx="4" fill="#34D399" />
          <rect x="168" y="54" width="22" height="78" rx="4" fill="#FBBF24" />
        </g>
      </svg>
    )
  }

  return (
    <svg className="story-art" viewBox="0 0 460 320" preserveAspectRatio="xMidYMid slice" fill="none">
      <defs>
        <linearGradient id="story-media-bg" x1="0" y1="0" x2="460" y2="320" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0F172A" />
          <stop offset="52%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
      </defs>
      <rect width="460" height="320" fill="url(#story-media-bg)" />
      <circle cx="350" cy="145" r="145" stroke="#93C5FD" strokeOpacity="0.16" strokeWidth="1.5" />
      <circle cx="350" cy="145" r="102" stroke="#BAE6FD" strokeOpacity="0.22" strokeWidth="1.5" />
      <circle cx="350" cy="145" r="64" fill="#38BDF8" fillOpacity="0.18" />
      <g transform="translate(214, 108)">
        <rect width="210" height="122" rx="14" fill="#0B132B" fillOpacity="0.65" stroke="#FFFFFF" strokeOpacity="0.2" />
        <rect x="20" y="54" width="8" height="22" rx="4" fill="#93C5FD" />
        <rect x="34" y="40" width="8" height="50" rx="4" fill="#FFFFFF" />
        <rect x="48" y="32" width="8" height="66" rx="4" fill="#38BDF8" />
        <rect x="62" y="46" width="8" height="38" rx="4" fill="#FFFFFF" />
        <rect x="76" y="28" width="8" height="74" rx="4" fill="#60A5FA" />
        <rect x="90" y="42" width="8" height="46" rx="4" fill="#FFFFFF" />
        <rect x="104" y="36" width="8" height="58" rx="4" fill="#BAE6FD" />
        <rect x="118" y="48" width="8" height="34" rx="4" fill="#FFFFFF" />
        <rect x="132" y="52" width="8" height="26" rx="4" fill="#93C5FD" />
        <rect x="158" y="47" width="32" height="32" rx="16" fill="#007AFF" />
        <path d="M171 57L181 63L171 69V57Z" fill="#FFFFFF" />
      </g>
    </svg>
  )
}

export function AppPreviewGallery({ appId }: { appId: string }) {
  if (appId === 'py-agent-studio') {
    return (
      <div className="detail-preview-grid">
        <div className="mockup-shot">
          <div className="mockup-chrome">
            <span className="dot red" />
            <span className="dot yellow" />
            <span className="dot green" />
            <span className="mockup-chrome-title">PyAgent Studio — 代码编辑区</span>
          </div>
          <div className="mockup-body mockup-code-split">
            <div className="mockup-code-dark">
              <div style={{ color: '#93C5FD' }}>import math</div>
              <div style={{ color: '#E2E8F0' }}>data = [42, 68, 91, 76, 98]</div>
              <div style={{ color: '#34D399' }}>render_svg_chart(data)</div>
            </div>
            <div className="mockup-chart-light">
              <div className="mockup-bar" style={{ height: '38%', background: '#818CF8' }} />
              <div className="mockup-bar" style={{ height: '62%', background: '#6366F1' }} />
              <div className="mockup-bar" style={{ height: '85%', background: '#7C3AED' }} />
              <div className="mockup-bar" style={{ height: '70%', background: '#A855F7' }} />
              <div className="mockup-bar" style={{ height: '94%', background: '#EC4899' }} />
            </div>
          </div>
        </div>

        <div className="mockup-shot">
          <div className="mockup-chrome">
            <span className="dot red" />
            <span className="dot yellow" />
            <span className="dot green" />
            <span className="mockup-chrome-title">内置模板与图表输出</span>
          </div>
          <div className="mockup-body" style={{ display: 'flex', gap: 10 }}>
            <div style={{ width: '36%', background: '#F5F5F7', borderRadius: 8, padding: 8 }}>
              <div style={{ height: 10, borderRadius: 4, background: '#007AFF', opacity: 0.16, marginBottom: 6 }} />
              <div style={{ height: 8, width: '80%', borderRadius: 4, background: '#D1D5DB', marginBottom: 6 }} />
              <div style={{ height: 8, width: '70%', borderRadius: 4, background: '#D1D5DB' }} />
            </div>
            <div style={{ flex: 1, background: '#F8FAFC', borderRadius: 8, padding: 10, border: '1px solid rgba(0,0,0,0.06)' }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#1D1D1F', marginBottom: 6 }}>月度增长柱状图 (.svg)</div>
              <div style={{ fontSize: 10.5, color: '#6E6E73' }}>支持一键定位至访达或跨端同步脚本片段</div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="detail-preview-grid">
      <div className="mockup-shot">
        <div className="mockup-chrome">
          <span className="dot red" />
          <span className="dot yellow" />
          <span className="dot green" />
          <span className="mockup-chrome-title">Media AI Studio — 播放器与详情</span>
        </div>
        <div className="mockup-body" style={{ background: 'linear-gradient(135deg, #0F172A, #1E3A8A)', color: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, fontWeight: 600 }}>示例音轨-C大调和弦.wav</span>
            <span style={{ fontSize: 10, opacity: 0.72 }}>44.1 kHz · Stereo</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 5, height: 42 }}>
            {[16, 30, 22, 38, 28, 36, 18, 32, 24, 34, 20, 28, 14, 26, 34, 20].map((h, i) => (
              <div
                key={i}
                style={{
                  width: 5,
                  height: h,
                  borderRadius: 99,
                  flexShrink: 0,
                  background: i % 3 === 0 ? '#60A5FA' : 'rgba(255,255,255,0.88)',
                }}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="mockup-shot">
        <div className="mockup-chrome">
          <span className="dot red" />
          <span className="dot yellow" />
          <span className="dot green" />
          <span className="mockup-chrome-title">格式转换与片段裁剪</span>
        </div>
        <div className="mockup-body" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {['MP3', 'M4A', 'WAV', 'MP4'].map((fmt, i) => (
              <span
                key={fmt}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '5px 0',
                  borderRadius: 6,
                  background: i === 0 ? '#007AFF' : '#F0F0F5',
                  color: i === 0 ? '#FFFFFF' : '#1D1D1F',
                }}
              >
                {fmt}
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
            <span style={{ fontSize: 11, color: '#6E6E73' }}>片段裁剪 · 1.25× 倍速 · 音量调节</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#007AFF' }}>导出成品</span>
          </div>
        </div>
      </div>
    </div>
  )
}
