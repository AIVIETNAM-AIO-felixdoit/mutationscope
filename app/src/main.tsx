import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// GitHub Pages cannot send an X-Frame-Options or frame-ancestors header, so refuse
// to render inside someone else's frame rather than be clickjacked into it.
if (window.top !== window.self) {
  window.top!.location.replace(window.self.location.href)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
