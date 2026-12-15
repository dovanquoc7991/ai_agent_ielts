import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import '@fontsource-variable/inter/wght.css'
import './styles/index.css'
import App from './App.tsx'
import { createQueryClient } from './api'
import { installSpeechUnlock } from './features/vocabulary/speech'
import { ToastProvider } from './components/ui'
import { I18nProvider } from './i18n'
import { GlobalErrorBoundary } from './router'
import { ThemeProvider } from './theme'

const queryClient = createQueryClient()
installSpeechUnlock()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GlobalErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <QueryClientProvider client={queryClient}>
            <ToastProvider>
              <App />
            </ToastProvider>
          </QueryClientProvider>
        </I18nProvider>
      </ThemeProvider>
    </GlobalErrorBoundary>
  </StrictMode>,
)
