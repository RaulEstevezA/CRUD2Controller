/**
 * The CRUD input of the workspace, without React: the text the user pastes or opens, the language they
 * chose, and the outside objects they want the controllers to take and return (decision 7); and what is
 * read from them. The web version reads one text (as DB2CRUD does); the desktop version
 * will open several files.
 */
import { analyzeSurface, type SurfaceAnalysis } from '../core/analysis/analyze.ts'
import { detectLanguage, readSurface, type SurfaceResult } from '../core/importers/code/registry.ts'
import { LANGUAGES } from '../core/importers/code/registry.ts'
import { matchObjects, type ObjectMatch } from '../core/objects/match.ts'
import type { CodeFile } from '../core/code/declarations.ts'
import type { ReadError } from '../core/code/reader.ts'
import type { LanguageId } from '../core/surface/types.ts'

/** What the user gave: a text and a language, or `auto` to detect it, and the outside objects, if any. */
export interface CrudInput {
  text: string
  language: LanguageId | 'auto'
  objects: string
}

export const EMPTY_INPUT: CrudInput = { text: '', language: 'auto', objects: '' }

/** The outside objects: none given, related to the components, or why they cannot be read. */
export type ObjectsRead =
  | { state: 'empty' }
  /** `file` keeps where the objects are declared and what they import, for the generated code */
  | { state: 'read'; matches: ObjectMatch[]; file: CodeFile }
  | { state: 'error'; error: ReadError }

/** What was read: nothing yet, or the result in a language, with its analysis and objects when it could be read. */
export type CrudRead =
  | { state: 'empty' }
  | { state: 'read'; language: LanguageId | null; result: SurfaceResult; analysis: SurfaceAnalysis | null; objects: ObjectsRead }

/**
 * Reads the input. An empty text is not an error: it waits for the user. The objects are read in the
 * language of the CRUD, as they belong to the same program.
 *
 * @returns The language used (chosen or detected), the surface or why it cannot be read, its analysis and
 *   the objects related to it.
 */
export function readCrud(input: CrudInput): CrudRead {
  if (input.text.trim() === '') return { state: 'empty' }
  const language = input.language === 'auto' ? (detectLanguage(input.text)?.id ?? null) : input.language
  const result = language ? readSurface([{ text: input.text }], language) : readSurface([{ text: input.text }])
  const analysis = result.ok ? analyzeSurface(result.surface) : null
  return {
    state: 'read',
    language,
    result,
    analysis,
    objects: readObjects(input.objects, result.ok ? result.surface.language : null, analysis),
  }
}

function readObjects(text: string, language: LanguageId | null, analysis: SurfaceAnalysis | null): ObjectsRead {
  if (text.trim() === '' || !language || !analysis) return { state: 'empty' }
  const read = LANGUAGES.find((item) => item.id === language)!.reader.read(text)
  return read.ok
    ? { state: 'read', matches: matchObjects(read.file.types, analysis), file: read.file }
    : { state: 'error', error: read.error }
}

/** Objects that wait for review: unsure of their component, or with fields that match nothing. */
export function pendingObjects(objects: ObjectsRead): number {
  if (objects.state !== 'read') return 0
  return objects.matches.filter(
    (match) => match.component && (match.confidence !== 'exact' || match.fields.some((field) => field.confidence !== 'exact')),
  ).length
}

/** The language a file is written in, by its extension; `null` when its name does not say. */
export function languageOfName(name: string): LanguageId | null {
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase()
  const byExtension: Record<string, LanguageId> = {
    py: 'python',
    pyi: 'python',
    ts: 'typescript',
    mts: 'typescript',
    cts: 'typescript',
    java: 'java',
    cs: 'csharp',
    php: 'php',
  }
  return byExtension[extension] ?? null
}
