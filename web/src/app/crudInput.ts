/**
 * The CRUD input of the workspace, without React: the text the user pastes or opens and the language they
 * chose, and what is read from them. The web version reads one text (as DB2CRUD does); the desktop version
 * will open several files.
 */
import { analyzeSurface, type SurfaceAnalysis } from '../core/analysis/analyze.ts'
import { detectLanguage, readSurface, type SurfaceResult } from '../core/importers/code/registry.ts'
import type { LanguageId } from '../core/surface/types.ts'

/** What the user gave: a text and a language, or `auto` to detect it. */
export interface CrudInput {
  text: string
  language: LanguageId | 'auto'
}

export const EMPTY_INPUT: CrudInput = { text: '', language: 'auto' }

/** What was read: nothing yet, or the result in a language, with its analysis when it could be read. */
export type CrudRead =
  { state: 'empty' } | { state: 'read'; language: LanguageId | null; result: SurfaceResult; analysis: SurfaceAnalysis | null }

/**
 * Reads the input. An empty text is not an error: it waits for the user.
 *
 * @returns The language used (chosen or detected), the surface or why it cannot be read, and its analysis.
 */
export function readCrud(input: CrudInput): CrudRead {
  if (input.text.trim() === '') return { state: 'empty' }
  const language = input.language === 'auto' ? (detectLanguage(input.text)?.id ?? null) : input.language
  const result = language ? readSurface([{ text: input.text }], language) : readSurface([{ text: input.text }])
  return { state: 'read', language, result, analysis: result.ok ? analyzeSurface(result.surface) : null }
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
