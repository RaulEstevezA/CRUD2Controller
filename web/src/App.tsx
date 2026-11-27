/**
 * Root component of the web version: the single screen of the tool, framed by the header and the footer
 * shared with the website and the other tools. Inside `main`: the presentation, the workspace and the links.
 */
import { useDeferredValue, useMemo, useState } from 'react'
import { EMPTY_INPUT, readCrud, type CrudInput } from './app/crudInput.ts'
import { Pane } from './components/common/Pane.tsx'
import { CrudPane } from './components/crud/CrudPane.tsx'
import { AppFooter } from './components/layout/AppFooter.tsx'
import { AppHeader } from './components/layout/AppHeader.tsx'
import { IntroPanel } from './components/layout/IntroPanel.tsx'
import { LinksPanel } from './components/layout/LinksPanel.tsx'
import { Workspace } from './components/layout/Workspace.tsx'
import { EXAMPLES, type ExampleId } from './examples/index.ts'
import { useI18n } from './i18n/useI18n.ts'
import './App.css'

export default function App() {
  const { t } = useI18n()
  // The input stays in memory only: it may be private code (personal_web_style UX_GUIDE.md)
  const [input, setInput] = useState<CrudInput>(EMPTY_INPUT)
  // Reading waits a frame so typing in a large text stays fluid
  const deferred = useDeferredValue(input)
  const read = useMemo(() => readCrud(deferred), [deferred])
  const pending = read.state === 'read' ? (read.analysis?.pending ?? 0) : 0

  function loadExample(id: ExampleId) {
    const example = EXAMPLES.find((item) => item.id === id)!
    // Replacing the user's own code needs their consent (personal_web_style components/modals.md)
    if (input.text.trim() !== '' && input.text !== example.text && !window.confirm(t.confirmReplace)) return
    setInput({ text: example.text, language: example.language })
  }

  return (
    <div className="app">
      <AppHeader />
      <main className="app__main">
        <IntroPanel onExample={loadExample} />
        <Workspace
          counts={{ design: pending }}
          errors={{ crud: read.state === 'read' && !read.result.ok }}
          panes={{
            crud: <CrudPane input={input} read={read} onChange={setInput} />,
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
