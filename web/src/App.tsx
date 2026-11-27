/**
 * Root component of the web version: the single screen of the tool, framed by the header and the footer
 * shared with the website and the other tools. Inside `main`: the presentation and the links; the workspace goes between them.
 */
import { AppFooter } from './components/layout/AppFooter.tsx'
import { AppHeader } from './components/layout/AppHeader.tsx'
import { IntroPanel } from './components/layout/IntroPanel.tsx'
import { LinksPanel } from './components/layout/LinksPanel.tsx'
import './App.css'

export default function App() {
  return (
    <div className="app">
      <AppHeader />
      <main className="app__main">
        <IntroPanel />
        <LinksPanel />
      </main>
      <AppFooter />
    </div>
  )
}
