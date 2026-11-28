/**
 * CRUD pane: where the user pastes, opens or drops the services and repositories to read, and chooses
 * their language or lets it be detected. A second section takes the outside objects the controllers should
 * take and return (decision 7), a third the conversions Mapper wrote for them, read in the same language, and a
 * fourth the crud-contract of DB2CRUD. Its footer says what was read, or where and why it could not be
 * (personal_web_style patterns/data-input.md and patterns/validation.md).
 */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import type { LanguageSupport } from '@codemirror/language'
import { languageOfName, type CrudInput, type CrudRead } from '../../app/crudInput.ts'
import { LANGUAGES } from '../../core/importers/code/registry.ts'
import { useI18n } from '../../i18n/useI18n.ts'
import { CodeEditor } from '../common/CodeEditor.tsx'
import { onTabListKeyDown } from '../common/tabKeys.ts'
import { editorLanguage } from '../common/editorLanguages.ts'
import { Pane } from '../common/Pane.tsx'
import './CrudPane.css'

/** Larger files are refused before reading, so a file dropped by mistake does not block the tab. */
const MAX_FILE_BYTES = 5 * 1024 * 1024

interface CrudPaneProps {
  input: CrudInput
  read: CrudRead
  onChange: (input: CrudInput) => void
}

/** The sections of the pane: the CRUD, and the optional outside objects and conversions of Mapper. */
const SECTIONS = ['crud', 'objects', 'mapper', 'contract'] as const

/** What each section other than the CRUD keeps of the input. */
const FIELDS = { objects: 'objects', mapper: 'mapper', contract: 'contract' } as const
type Section = (typeof SECTIONS)[number]

export function CrudPane({ input, read, onChange }: CrudPaneProps) {
  const { t } = useI18n()
  const [section, setSection] = useState<Section>('crud')
  // The text of the section shown, and how to change it
  const current = section === 'crud' ? input.text : (input[FIELDS[section]] ?? '')
  const setCurrent = (text: string) => onChange(section === 'crud' ? { ...input, text } : { ...input, [FIELDS[section]]: text })
  const fileInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [fileProblem, setFileProblem] = useState<string | null>(null)
  const language = read.state === 'read' ? read.language : input.language === 'auto' ? null : input.language
  const [highlighting, setHighlighting] = useState<{ id: string; support: LanguageSupport } | null>(null)

  useEffect(() => {
    let active = true
    const id = language ?? 'text'
    void editorLanguage(id).then((support) => {
      if (active) setHighlighting({ id, support })
    })
    return () => {
      active = false
    }
  }, [language])

  async function open(file: File) {
    setFileProblem(null)
    if (file.size > MAX_FILE_BYTES) {
      setFileProblem(t.fileTooLarge(file.name))
      return
    }
    try {
      const text = await file.text()
      if (section === 'crud') onChange({ ...input, text, language: languageOfName(file.name) ?? input.language })
      else setCurrent(text)
    } catch {
      setFileProblem(t.fileError(file.name))
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    const file = event.dataTransfer.files[0]
    if (file) void open(file)
  }

  const actions = (
    <>
      <select
        className="select"
        aria-label={t.codeLanguageLabel}
        value={input.language}
        onChange={(event) => onChange({ ...input, language: event.target.value as CrudInput['language'] })}
      >
        <option value="auto">{t.languageAuto}</option>
        {LANGUAGES.map((item) => (
          <option key={item.id} value={item.id}>
            {t.languageNames[item.id]}
          </option>
        ))}
      </select>
      <button type="button" className="button" onClick={() => fileInput.current?.click()}>
        {t.openFile}
      </button>
      <button type="button" className="button" disabled={current === ''} onClick={() => setCurrent('')}>
        {t.clear}
      </button>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".py,.pyi,.ts,.mts,.cts,.java,.cs,.php,.json,text/plain"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Emptied so the same file can be opened again
          event.target.value = ''
          if (file) void open(file)
        }}
      />
    </>
  )

  return (
    <Pane
      title={t.workspaceParts.crud}
      actions={actions}
      footer={
        section === 'crud' ? (
          <Status read={read} problem={fileProblem} receivedFrom={input.receivedFrom} />
        ) : section === 'objects' ? (
          <ObjectsStatus read={read} problem={fileProblem} />
        ) : section === 'mapper' ? (
          <MapperStatus read={read} problem={fileProblem} />
        ) : (
          <ContractStatus read={read} problem={fileProblem} />
        )
      }
    >
      <div className="crud-pane__body">
        <div
          className="section-tabs"
          role="tablist"
          aria-label={t.inputSectionsLabel}
          onKeyDown={(event) => onTabListKeyDown(event, (index) => setSection(SECTIONS[index]))}
        >
          {SECTIONS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`crud-tab-${id}`}
              aria-selected={section === id}
              aria-controls="crud-editor"
              tabIndex={section === id ? 0 : -1}
              className="section-tabs__tab"
              onClick={() => setSection(id)}
            >
              {t.inputSections[id]}
              {id === 'objects' && read.state === 'read' && read.objects.state === 'read' && (
                <span className="section-tabs__count">{read.objects.matches.length}</span>
              )}
              {id === 'mapper' && read.state === 'read' && read.mapper.state === 'read' && (
                <span className="section-tabs__count">{read.mapper.conversions.length}</span>
              )}
            </button>
          ))}
        </div>
        <div
          id="crud-editor"
          role="tabpanel"
          aria-labelledby={`crud-tab-${section}`}
          className="crud-pane__editor"
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDropCapture={drop}
        >
          <CodeEditor
            value={current}
            onChange={setCurrent}
            language={highlighting?.support ?? null}
            label={
              { crud: t.crudInputLabel, objects: t.objectsInputLabel, mapper: t.mapperInputLabel, contract: t.contractInputLabel }[section]
            }
            placeholder={
              { crud: t.crudPlaceholder, objects: t.objectsPlaceholder, mapper: t.mapperPlaceholder, contract: t.contractPlaceholder }[
                section
              ]
            }
            errorLine={errorLine(read, section)}
          />
          {dragging && <div className="crud-pane__drop">{t.dropFile}</div>}
        </div>
      </div>
    </Pane>
  )
}

/** The footer line: waiting, what was read, or the problem and where it is. */
function Status({ read, problem, receivedFrom }: { read: CrudRead; problem: string | null; receivedFrom?: string }) {
  const { t } = useI18n()
  if (problem)
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {problem}
      </p>
    )
  if (read.state === 'empty') return <p className="crud-pane__status">{t.crudWaiting}</p>
  if (!read.result.ok) {
    const { error } = read.result
    const position = 'line' in error && error.line !== undefined ? t.position(error.line, error.column ?? 1) : null
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {position && <strong>{position}</strong>}
        {position && ' · '}
        {t.readErrors[error.code]}
      </p>
    )
  }
  const { components, types } = read.result.surface
  if (components.length === 0) return <p className="crud-pane__status crud-pane__status--warning">{t.noComponents}</p>
  const services = components.filter((component) => component.role === 'service').length
  return (
    <p className="crud-pane__status crud-pane__status--ok">
      {receivedFrom && `${t.receivedFrom(receivedFrom)} · `}
      {t.readSummary(t.languageNames[read.result.surface.language], services, components.length - services, types.length)}
    </p>
  )
}

/** The line of the error of the section shown, to highlight it in the editor. */
function errorLine(read: CrudRead, section: Section): number | null {
  if (read.state !== 'read') return null
  if (section === 'crud') return !read.result.ok && 'line' in read.result.error ? (read.result.error.line ?? null) : null
  if (section === 'contract') return null
  const other = section === 'objects' ? read.objects : read.mapper
  return other.state === 'error' ? (other.error.line ?? null) : null
}

/** The footer of the contract section: optional, waiting for the CRUD, what it made sure of, or why it cannot be read. */
function ContractStatus({ read, problem }: { read: CrudRead; problem: string | null }) {
  const { t } = useI18n()
  if (problem)
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {problem}
      </p>
    )
  if (read.state !== 'read' || !read.result.ok) return <p className="crud-pane__status">{t.contractWaitCrud}</p>
  const { contract } = read
  if (contract.state === 'empty') return <p className="crud-pane__status">{t.contractWaiting}</p>
  if (contract.state === 'error')
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {t.contractErrors[contract.error.error]}
      </p>
    )
  return (
    <p className={`crud-pane__status ${contract.matched > 0 ? 'crud-pane__status--ok' : 'crud-pane__status--warning'}`}>
      {t.contractSummary(contract.matched)}
    </p>
  )
}

/** The footer of the Mapper section: optional, waiting for the CRUD, the conversions found, or why it cannot be read. */
function MapperStatus({ read, problem }: { read: CrudRead; problem: string | null }) {
  const { t } = useI18n()
  if (problem)
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {problem}
      </p>
    )
  if (read.state !== 'read' || !read.result.ok) return <p className="crud-pane__status">{t.mapperWaitCrud}</p>
  const { mapper } = read
  if (mapper.state === 'empty') return <p className="crud-pane__status">{t.mapperWaiting}</p>
  if (mapper.state === 'error') {
    const { error } = mapper
    const position = error.line !== undefined ? t.position(error.line, error.column ?? 1) : null
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {position && <strong>{position}</strong>}
        {position && ' · '}
        {t.readErrors[error.code]}
      </p>
    )
  }
  if (mapper.conversions.length === 0) return <p className="crud-pane__status crud-pane__status--warning">{t.mapperNone}</p>
  return <p className="crud-pane__status crud-pane__status--ok">{t.mapperSummary(mapper.conversions.length)}</p>
}

/** The footer of the objects section: optional, waiting for the CRUD, related, or why they cannot be read. */
function ObjectsStatus({ read, problem }: { read: CrudRead; problem: string | null }) {
  const { t } = useI18n()
  if (problem)
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {problem}
      </p>
    )
  if (read.state !== 'read' || !read.result.ok) return <p className="crud-pane__status">{t.objectsWaitCrud}</p>
  const { objects } = read
  if (objects.state === 'empty') return <p className="crud-pane__status">{t.objectsWaiting}</p>
  if (objects.state === 'error') {
    const { error } = objects
    const position = error.line !== undefined ? t.position(error.line, error.column ?? 1) : null
    return (
      <p className="crud-pane__status crud-pane__status--error" role="alert">
        {position && <strong>{position}</strong>}
        {position && ' · '}
        {t.readErrors[error.code]}
      </p>
    )
  }
  const related = objects.matches.filter((match) => match.component !== null).length
  return (
    <p className={`crud-pane__status ${related === objects.matches.length ? 'crud-pane__status--ok' : 'crud-pane__status--warning'}`}>
      {t.objectsSummary(objects.matches.length, related)}
    </p>
  )
}
