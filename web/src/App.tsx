/**
 * Root component of the web version: the single screen of the tool, framed by the header and the footer
 * shared with the website and the other tools. Inside `main`: the presentation, the workspace and the links.
 */
import { Pane } from './components/common/Pane.tsx'
import { AppFooter } from './components/layout/AppFooter.tsx'
import { AppHeader } from './components/layout/AppHeader.tsx'
import { IntroPanel } from './components/layout/IntroPanel.tsx'
import { LinksPanel } from './components/layout/LinksPanel.tsx'
import { Workspace } from './components/layout/Workspace.tsx'
import { useI18n } from './i18n/useI18n.ts'
import './App.css'

export default function App() {
  const { t } = useI18n()

  return (
    <div className="app">
      <AppHeader />
      <main className="app__main">
        <IntroPanel />
        <Workspace
          panes={{
            crud: (
              <Pane title={t.workspaceParts.crud}>
                <p className="pane-empty">{t.crudEmpty}</p>
              </Pane>
            ),
            design: (
              <Pane title={t.workspaceParts.design}>
                <p className="pane-empty">{t.designEmpty}</p>
              </Pane>
            ),
            project: (
              <Pane title={t.workspaceParts.project}>
                <p className="pane-empty">{t.projectEmpty}</p>
              </Pane>
            ),
          }}
        />
        <LinksPanel />
      </main>
      <AppFooter />
    </div>
  )
}
