/**
 * Root component of the web version: the single screen of the tool, framed by the header and the footer
 * shared with the website and the other tools. Inside `main`: the presentation, the workspace and the links.
 */
import { useDeferredValue, useMemo, useState } from 'react'
import { convertedObjects, EMPTY_INPUT, pendingObjects, readCrud, type CrudInput } from './app/crudInput.ts'
import { takeAtStart } from './app/handoff.ts'
import { CrudPane } from './components/crud/CrudPane.tsx'
import { DesignPane } from './components/design/DesignPane.tsx'
import { ProjectPane } from './components/project/ProjectPane.tsx'
import { generateProject, generatorOf } from './core/generators/registry.ts'
import { DEFAULT_SETTINGS, normalizeSettings, type GenerationSettings } from './core/generators/settings.ts'
import { useStoredState } from './hooks/useStoredState.ts'
import { buildDesign, confirmResource, editOperation, NO_EDITS, type DesignEdits } from './core/design/design.ts'
import { useHistory } from './hooks/useHistory.ts'
import { useUndoShortcuts } from './hooks/useUndoShortcuts.ts'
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
  // The input stays in memory only: it may be private code (personal_web_style UX_GUIDE.md). It starts with the
  // CRUD another tool handed over, if any
  const [input, setInput] = useState<CrudInput>(() => takeAtStart() ?? EMPTY_INPUT)
  // Reading waits a frame so typing in a large text stays fluid
  const deferred = useDeferredValue(input)
  const read = useMemo(() => readCrud(deferred), [deferred])
  // The user's edits of the design, with undo and redo; the design is the analysis with them applied
  const edits = useHistory<DesignEdits>(NO_EDITS)
  useUndoShortcuts(edits)
  const design = useMemo(
    () => (read.state === 'read' && read.analysis ? buildDesign(read.analysis, edits.present) : null),
    [read, edits.present],
  )
  const converted = useMemo(() => convertedObjects(read), [read])
  const waitingObjects = read.state === 'read' ? pendingObjects(read.objects, converted) : 0
  const pending = (design?.pending ?? 0) + waitingObjects
  // The generation settings are a preference: remembered in this browser, unlike the code
  const [stored, setStored] = useStoredState<GenerationSettings>('crud2controller.settings', () => DEFAULT_SETTINGS)
  const settings = useMemo(() => normalizeSettings(stored), [stored])
  const language = read.state === 'read' && read.result.ok ? read.result.surface.language : null
  // There is no Generate button: the files follow the code, the design and the settings
  const project = useMemo(() => {
    if (read.state !== 'read' || !read.result.ok || !design) return null
    const objects = read.objects.state === 'read' ? { matches: read.objects.matches, file: read.objects.file } : null
    const mapper = read.mapper.state === 'read' ? read.mapper.file : null
    return generateProject({ surface: read.result.surface, design, objects, mapper, settings })
  }, [read, design, settings])

  /** A new input; emptying it or loading an example starts over, as the edits belonged to the old code. */
  function changeInput(next: CrudInput) {
    if (next.text.trim() === '') {
      edits.reset(NO_EDITS)
      // Emptied, it is no longer the code that was handed over
      setInput({ ...next, receivedFrom: undefined })
      return
    }
    setInput(next)
  }

  function loadExample(id: ExampleId) {
    const example = EXAMPLES.find((item) => item.id === id)!
    // Replacing the user's own code needs their consent (personal_web_style components/modals.md)
    if (input.text.trim() !== '' && input.text !== example.text && !window.confirm(t.confirmReplace)) return
    edits.reset(NO_EDITS)
    setInput({ text: example.text, language: example.language, objects: example.objects ?? '' })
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
            crud: <CrudPane input={input} read={read} onChange={changeInput} />,
            design: (
              <DesignPane
                design={design}
                objects={read.state === 'read' && read.objects.state === 'read' ? read.objects.matches : []}
                pendingObjects={waitingObjects}
                converted={converted}
                history={edits}
                onEdit={(component, operation, change) => edits.push(editOperation(edits.present, component, operation, change))}
                onConfirmResource={(component) => edits.push(confirmResource(edits.present, component))}
                onReset={() => edits.push(NO_EDITS)}
              />
            ),
            project: (
              <ProjectPane
                language={language}
                containers={language ? (generatorOf(language)?.containers ?? ['none']) : ['none']}
                settings={settings}
                files={project?.files ?? []}
                onSettingsChange={(change) => setStored({ ...settings, ...change })}
              />
            ),
          }}
        />
        <LinksPanel />
      </main>
      <AppFooter />
    </div>
  )
}
