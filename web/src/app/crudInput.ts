/**
 * The CRUD input of the workspace, without React: the text the user pastes or opens, the language they
 * chose, and the outside objects they want the controllers to take and return (decision 7); and what is
 * read from them. The web version reads one text (as DB2CRUD does); the desktop version
 * will open several files.
 */
import { analyzeSurface, type SurfaceAnalysis } from '../core/analysis/analyze.ts'
import { detectLanguage, readSurface, type SurfaceResult } from '../core/importers/code/registry.ts'
import { LANGUAGES } from '../core/importers/code/registry.ts'
import { applyCrudContract, readCrudContract, type ContractRead, type CrudContract } from '../core/importers/contract/crudContract.ts'
import { readConversions, type Conversion } from '../core/objects/conversions.ts'
import { matchObjects, type ObjectMatch } from '../core/objects/match.ts'
import type { CodeFile } from '../core/code/declarations.ts'
import type { ReadError } from '../core/code/reader.ts'
import type { LanguageId } from '../core/surface/types.ts'

/** What the user gave: a text and a language, or `auto` to detect it, and the outside objects, if any. */
export interface CrudInput {
  text: string
  language: LanguageId | 'auto'
  objects: string
  /** The conversions Mapper wrote for the user's project, if any: the controllers call them */
  mapper?: string
  /** The crud-contract.json of DB2CRUD, if the CRUD comes from it: what each operation is */
  contract?: string
  /** The tool that handed the CRUD over ("Continue in CRUD2Controller"), while it is its code */
  receivedFrom?: string
}

export const EMPTY_INPUT: CrudInput = { text: '', language: 'auto', objects: '', mapper: '' }

/** Mapper's code: none given, the conversions found in it, or why it cannot be read. */
export type MapperRead =
  { state: 'empty' } | { state: 'read'; conversions: Conversion[]; file: CodeFile } | { state: 'error'; error: ReadError }

/** The outside objects: none given, related to the components, or why they cannot be read. */
export type ObjectsRead =
  | { state: 'empty' }
  /** `file` keeps where the objects are declared and what they import, for the generated code */
  | { state: 'read'; matches: ObjectMatch[]; file: CodeFile }
  | { state: 'error'; error: ReadError }

/** What was read: nothing yet, or the result in a language, with its analysis and objects when it could be read. */
export type CrudRead =
  | { state: 'empty' }
  | {
      state: 'read'
      language: LanguageId | null
      result: SurfaceResult
      analysis: SurfaceAnalysis | null
      objects: ObjectsRead
      mapper: MapperRead
      contract: ContractState
    }

/** DB2CRUD's contract: none given, how many operations of the code it made sure of, or why it cannot be read. */
export type ContractState =
  { state: 'empty' } | { state: 'read'; matched: number } | { state: 'error'; error: Extract<ContractRead, { ok: false }> }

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
  const analyzed = result.ok ? analyzeSurface(result.surface) : null
  // The contract, when given, says what each operation it lists is: the code says the rest
  const contract = readContract(input.contract ?? '', result.ok ? result.surface.language : null)
  const applied = analyzed && contract.state === 'read' ? applyCrudContract(analyzed, contract.contract) : null
  const analysis = applied?.analysis ?? analyzed
  return {
    state: 'read',
    language,
    result,
    analysis,
    objects: readObjects(input.objects, result.ok ? result.surface.language : null, analysis),
    mapper: readMapper(input.mapper ?? '', result.ok ? result.surface.language : null),
    contract:
      contract.state === 'read'
        ? { state: 'read', matched: applied?.matched ?? 0 }
        : contract.state === 'error'
          ? contract
          : { state: 'empty' },
  }
}

function readContract(
  text: string,
  language: LanguageId | null,
): { state: 'empty' } | { state: 'read'; contract: CrudContract } | Extract<ContractState, { state: 'error' }> {
  if (text.trim() === '' || !language) return { state: 'empty' }
  const read = readCrudContract(text, language)
  return read.ok ? { state: 'read', contract: read.contract } : { state: 'error', error: read }
}

/** Reads Mapper's code in the language of the CRUD, as it belongs to the same program. */
function readMapper(text: string, language: LanguageId | null): MapperRead {
  if (text.trim() === '' || !language) return { state: 'empty' }
  const read = LANGUAGES.find((item) => item.id === language)!.reader.read(text)
  return read.ok ? { state: 'read', conversions: readConversions(read.file), file: read.file } : { state: 'error', error: read.error }
}

function readObjects(text: string, language: LanguageId | null, analysis: SurfaceAnalysis | null): ObjectsRead {
  if (text.trim() === '' || !language || !analysis) return { state: 'empty' }
  const read = LANGUAGES.find((item) => item.id === language)!.reader.read(text)
  return read.ok
    ? { state: 'read', matches: matchObjects(read.file.types, analysis), file: read.file }
    : { state: 'error', error: read.error }
}

/** Objects that wait for review: unsure of their component, or with fields that match nothing. */
export function pendingObjects(objects: ObjectsRead, converted: ReadonlySet<string> = new Set()): number {
  if (objects.state !== 'read') return 0
  // A field with no match is not pending when Mapper's code converts the object: it gives that field its value
  return objects.matches.filter(
    (match) =>
      match.component &&
      (match.confidence !== 'exact' || (!converted.has(match.object.name) && match.fields.some((field) => field.confidence !== 'exact'))),
  ).length
}

/** The objects Mapper's code converts to or from the resource of their component. */
export function convertedObjects(read: CrudRead): ReadonlySet<string> {
  if (read.state !== 'read' || read.objects.state !== 'read' || read.mapper.state !== 'read' || !read.analysis) return new Set()
  const { conversions } = read.mapper
  const resources = new Map(read.analysis.components.map((item) => [item.component.name, item.resource?.name ?? null]))
  return new Set(
    read.objects.matches
      .filter((match) => {
        const resource = match.component ? resources.get(match.component) : null
        return (
          !!resource &&
          conversions.some(
            (conversion) =>
              (conversion.from === match.object.name && conversion.to === resource) ||
              (conversion.from === resource && conversion.to === match.object.name),
          )
        )
      })
      .map((match) => match.object.name),
  )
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
