/**
 * The project DB2CRUD hands over with "Continue in CRUD2Controller" (personal_web_style
 * patterns/tool-continuity.md): it leaves it in sessionStorage under `crud2controller.incoming` and opens this
 * tool in the same tab, which reads it once and removes it. Nothing travels in the URL.
 *
 * It is `{ format: 'crud-handoff', version: 1, from: 'db2crud', files: [{ path, content }], contract }`: the
 * files of the generated project and its `crud-contract.json`. The content comes from outside the page, so
 * anything unexpected is rejected.
 */
import { LANGUAGES } from '../code/registry.ts'
import type { LanguageId } from '../../surface/types.ts'

/** Where DB2CRUD leaves the project for this tool. */
export const INCOMING_KEY = 'crud2controller.incoming'

export const HANDOFF_FORMAT = 'crud-handoff'
export const HANDOFF_VERSION = 1

/** Larger handoffs are refused, as a file of that size would be (5 MB, the CRUD pane's limit). */
export const MAX_HANDOFF_SIZE = 5 * 1024 * 1024

/** The tools that can hand over a CRUD, by the id they send. */
const SENDERS = { db2crud: 'DB2CRUD' } as const

export type SenderId = keyof typeof SENDERS

/** A project handed over by another tool. */
export interface CrudHandoff {
  from: SenderId
  files: { path: string; content: string }[]
  /** Its `crud-contract.json`, when it came with one */
  contract: string
}

/** Checks a received handoff; `null` when it is not one this tool reads. */
export function readCrudHandoff(raw: string): CrudHandoff | null {
  if (raw.length > MAX_HANDOFF_SIZE) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const data = value as Record<string, unknown>
  if (data.format !== HANDOFF_FORMAT || data.version !== HANDOFF_VERSION) return null
  if (typeof data.from !== 'string' || !(data.from in SENDERS) || !Array.isArray(data.files)) return null
  const files = (data.files as unknown[]).flatMap((file) => {
    const item = file as { path?: unknown; content?: unknown }
    return typeof item?.path === 'string' && typeof item.content === 'string' ? [{ path: item.path, content: item.content }] : []
  })
  if (files.length === 0) return null
  return { from: data.from as SenderId, files, contract: typeof data.contract === 'string' ? data.contract : '' }
}

/** Takes the project left for this tool in sessionStorage, once: it is removed as soon as it is read. */
export function takeIncoming(storage: Pick<Storage, 'getItem' | 'removeItem'>): CrudHandoff | null {
  try {
    const raw = storage.getItem(INCOMING_KEY)
    if (raw === null) return null
    storage.removeItem(INCOMING_KEY)
    return readCrudHandoff(raw)
  } catch {
    return null
  }
}

/** The name of the tool that sent a handoff, as the interface shows it. */
export const senderName = (from: SenderId) => SENDERS[from]

/** Extensions of the source files of each language the CRUD can be written in. */
const EXTENSIONS: Record<LanguageId, RegExp> = {
  python: /\.pyi?$/,
  typescript: /\.(ts|mts|cts)$/,
  java: /\.java$/,
  csharp: /\.cs$/,
  php: /\.php$/,
}

/** Folders and files of tests: not part of what the controllers call. */
const TESTS = /(^|\/)(src\/test|tests?|__tests__)\/|\.(test|spec)\.ts$|(^|\/)test_[^/]*\.py$/

/**
 * The language of a handoff, from its contract, and the text of its CRUD: its source files in that language,
 * without its tests, one after the other as if they had been pasted.
 *
 * @returns `null` for the language when the contract does not name one of the languages this tool reads.
 */
export function crudOfHandoff(handoff: CrudHandoff): { language: LanguageId | null; text: string } {
  let named: unknown = null
  try {
    named = (JSON.parse(handoff.contract) as { stack?: { language?: unknown } })?.stack?.language ?? null
  } catch {
    // No contract, or not JSON: the language is detected from the code
  }
  const language = LANGUAGES.find((item) => item.id === named)?.id ?? null
  const sources = handoff.files.filter(
    (file) => !TESTS.test(file.path) && (language ? EXTENSIONS[language] : /\.(pyi?|ts|java|cs|php)$/).test(file.path),
  )
  return { language, text: sources.map((file) => file.content.replace(/\n*$/, '\n')).join('\n') }
}
