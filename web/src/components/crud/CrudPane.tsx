/**
 * CRUD pane: where the user pastes, opens or drops the services and repositories to read, and chooses
 * their language or lets it be detected. Its footer says what was read, or where and why it could not be
 * (personal_web_style patterns/data-input.md and patterns/validation.md).
 */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import type { LanguageSupport } from '@codemirror/language'
import { languageOfName, type CrudInput, type CrudRead } from '../../app/crudInput.ts'
import { LANGUAGES } from '../../core/importers/code/registry.ts'
import { useI18n } from '../../i18n/useI18n.ts'
import { CodeEditor } from '../common/CodeEditor.tsx'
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

export function CrudPane({ input, read, onChange }: CrudPaneProps) {
  const { t } = useI18n()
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
      onChange({ ...input, text, language: languageOfName(file.name) ?? input.language })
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
      <button type="button" className="button" disabled={input.text === ''} onClick={() => onChange({ ...input, text: '' })}>
        {t.clear}
      </button>
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".py,.pyi,.ts,.mts,.cts,.java,.cs,.php,text/plain"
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
    <Pane title={t.workspaceParts.crud} actions={actions} footer={<Status read={read} problem={fileProblem} />}>
      <div
        className="crud-pane__editor"
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDropCapture={drop}
      >
        <CodeEditor
          value={input.text}
          onChange={(text) => onChange({ ...input, text })}
          language={highlighting?.support ?? null}
          label={t.crudInputLabel}
          placeholder={t.crudPlaceholder}
          errorLine={read.state === 'read' && !read.result.ok && 'line' in read.result.error ? (read.result.error.line ?? null) : null}
        />
        {dragging && <div className="crud-pane__drop">{t.dropFile}</div>}
      </div>
    </Pane>
  )
}

/** The footer line: waiting, what was read, or the problem and where it is. */
function Status({ read, problem }: { read: CrudRead; problem: string | null }) {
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
      {t.readSummary(t.languageNames[read.result.surface.language], services, components.length - services, types.length)}
    </p>
  )
}
