/**
 * Project pane: the settings of the generated controllers, only with the containers the language offers;
 * whether those settings are verified; the tree of generated files with a viewer; and the ways to take them:
 * copy, download one file or all of them as a .zip. Everything is written in the browser.
 */
import type { LanguageSupport } from '@codemirror/language'
import { useEffect, useState } from 'react'
import { downloadBlob } from '../../app/download.ts'
import type { GeneratedFile } from '../../core/export/files.ts'
import { createZip } from '../../core/export/zip.ts'
import type { ContainerId, GenerationSettings, ResponseChoice } from '../../core/generators/settings.ts'
import { isVerified } from '../../core/generators/verified.ts'
import type { LanguageId } from '../../core/surface/types.ts'
import { useCopy } from '../../hooks/useCopy.ts'
import { useI18n } from '../../i18n/useI18n.ts'
import { CodeEditor } from '../common/CodeEditor.tsx'
import { editorLanguage, languageOfFile } from '../common/editorLanguages.ts'
import { Pane } from '../common/Pane.tsx'
import { FileTree } from './FileTree.tsx'
import './ProjectPane.css'

export interface ProjectPaneProps {
  /** The language of the CRUD, which the controllers are written in; `null` while nothing is read */
  language: LanguageId | null
  /** The containers the language's generator offers */
  containers: readonly ContainerId[]
  settings: GenerationSettings
  files: GeneratedFile[]
  onSettingsChange: (change: Partial<GenerationSettings>) => void
}

const RESPONSES: ResponseChoice[] = ['dto', 'entity']

/** Name of the .zip and of its folder. */
const ARCHIVE = 'controllers'

export function ProjectPane({ language, containers, settings, files, onSettingsChange }: ProjectPaneProps) {
  const { t } = useI18n()
  const [chosen, setChosen] = useState<string | null>(null)
  const [highlighting, setHighlighting] = useState<LanguageSupport | null>(null)
  const { copied, copy } = useCopy()
  // The chosen file while it exists; the notes otherwise, which say what was written and what is left
  const file = files.find((item) => item.path === chosen) ?? files.find((item) => item.path === 'CONTROLLERS.md') ?? files[0] ?? null
  const todos = files.reduce((total, item) => total + (item.content.match(/\bTODO\b/g)?.length ?? 0), 0)
  const container = containers.includes(settings.container) ? settings.container : 'none'
  const verified = language !== null && isVerified(language, { ...settings, container })

  useEffect(() => {
    let active = true
    void editorLanguage(file ? languageOfFile(file.path) : 'text').then((loaded) => {
      if (active) setHighlighting(loaded)
    })
    return () => {
      active = false
    }
  }, [file])

  function downloadZip() {
    const archive = createZip(files.map((item) => ({ name: `${ARCHIVE}/${item.path}`, content: item.content })))
    downloadBlob(new Blob([archive], { type: 'application/zip' }), `${ARCHIVE}.zip`)
  }

  // Continue in Controller2API (personal_web_style patterns/tool-continuity.md). Hidden until Raúl has tried
  // Controller2API: then uncomment this, the button below, CONTROLLER2API_URL in app/links.ts and
  // continueInController2API in i18n/messages.ts. The controllers travel in sessionStorage, never in the URL, and
  // Controller2API reads them once (its core/importers/handoff/controllerHandoff.ts): the code to read, and the
  // contract that says what each operation is.
  //
  // function continueInController2API() {
  //   const contract = files.find((item) => item.path === 'controller-contract.json')?.content ?? ''
  //   const code = files.filter((item) => item.path !== 'controller-contract.json' && item.path !== 'CONTROLLERS.md')
  //   const handoff = { format: 'controller-handoff', version: 1, from: 'crud2controller', files: code, contract }
  //   sessionStorage.setItem('controller2api.incoming', JSON.stringify(handoff))
  //   window.location.assign(CONTROLLER2API_URL)
  // }

  function downloadFile(item: GeneratedFile) {
    downloadBlob(new Blob([item.content], { type: 'text/plain;charset=utf-8' }), item.path.split('/').pop() ?? item.path)
  }

  return (
    <Pane
      title={t.workspaceParts.project}
      footer={
        <div className="project__footer">
          <p className="project__file">
            {file ? <span className="mono">{file.path}</span> : <span>{t.projectEmpty}</span>}
            {files.length > 0 && todos > 0 && <span className="project__todos"> · {t.todoCount(todos)}</span>}
          </p>
          <div className="actions">
            {/* Hidden until Raúl has tried Controller2API: see continueInController2API above
            <button type="button" className="button" disabled={files.length === 0} onClick={continueInController2API}>
              {t.continueInController2API}
            </button>
            */}
            <button type="button" className="button" disabled={!file} onClick={() => file && void copy(file.content)}>
              {copied ? t.copied : t.copy}
            </button>
            <button type="button" className="button" disabled={!file} onClick={() => file && downloadFile(file)}>
              {t.downloadFile}
            </button>
            <button type="button" className="button button--primary" disabled={files.length === 0} onClick={downloadZip}>
              {t.downloadZip(files.length)}
            </button>
          </div>
        </div>
      }
    >
      <div className="project">
        <div className="project__settings" role="group" aria-label={t.settingsLabel}>
          <label className="field">
            <span>{t.containerLabel}</span>
            <select
              className="select"
              value={container}
              disabled={containers.length < 2}
              onChange={(event) => onSettingsChange({ container: event.target.value as ContainerId })}
            >
              {containers.map((id) => (
                <option key={id} value={id}>
                  {t.containers[id]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t.responseLabel}</span>
            <select
              className="select"
              value={settings.response}
              onChange={(event) => onSettingsChange({ response: event.target.value as ResponseChoice })}
            >
              {RESPONSES.map((id) => (
                <option key={id} value={id}>
                  {t.responses[id]}
                </option>
              ))}
            </select>
          </label>
          {settings.response === 'entity' && (
            <p className="project__notice" role="status">
              {t.entityNotice}
            </p>
          )}
        </div>
        {language !== null && (
          <p className={verified ? 'project__verified project__verified--ok' : 'project__verified'}>
            {verified ? t.verified : t.notVerified}
          </p>
        )}
        {files.length === 0 ? (
          <p className="pane-empty">{t.projectEmpty}</p>
        ) : (
          <div className="project__browser">
            <FileTree files={files} selected={file?.path ?? null} onSelect={setChosen} />
            <div className="project__viewer">
              <CodeEditor value={file?.content ?? ''} language={highlighting} readOnly label={t.fileLabel(file?.path ?? '')} />
            </div>
          </div>
        )}
      </div>
    </Pane>
  )
}
