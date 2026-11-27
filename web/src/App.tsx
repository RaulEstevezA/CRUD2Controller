/**
 * Root component of the web version: the single screen of the tool, framed by the header and the footer
 * shared with the website and the other tools. The presentation, workspace and links go inside `main`.
 */
import { AppFooter } from './components/layout/AppFooter.tsx'
import { AppHeader } from './components/layout/AppHeader.tsx'
import './App.css'

export default function App() {
  return (
    <div className="app">
      <AppHeader />
      <main className="app__main" />
      <AppFooter />
    </div>
  )
}
