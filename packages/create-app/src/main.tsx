import React from 'react'
import { createRoot } from 'react-dom/client'
import { isDesktopHost, openInDesktop } from '@okaybase/sdk'
import { helloLocal } from './local/hello.js'

function App() {
  const [out, setOut] = React.useState<string>('')
  const desktop = isDesktopHost()

  const run = async () => {
    try {
      const res = await helloLocal({ name: 'Builder' })
      setOut(JSON.stringify(res, null, 2))
    } catch (err) {
      setOut(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>{{APP_NAME}}</h1>
      <p>Environment: {desktop ? 'Desktop Host' : 'Web Browser'}</p>
      <button onClick={run}>Run helloLocal</button>
      {!desktop && (
        <button style={{ marginLeft: 8 }} onClick={() => openInDesktop('{{APP_ID}}')}>
          Open in Desktop
        </button>
      )}
      {out && <pre>{out}</pre>}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
