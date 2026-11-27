/**
 * The `crud-contract.json` DB2CRUD writes next to a generated project (docs/interoperability.md). It says what
 * each operation of each service is, so nothing has to be guessed about them: every operation it lists is
 * `exact`. It does not give the signatures of the operations (one of the gaps of decision 6), so it goes
 * with the code: the code gives what each operation takes and returns, the contract what it is.
 *
 * Services and operations are matched by name, and the fields of `by` (column names) by their words, as
 * DB2CRUD names them; anything that does not match keeps what the analysis of the code found.
 */
import type { SurfaceAnalysis } from '../../analysis/analyze.ts'
import type { OperationKind } from '../../analysis/operations.ts'
import { camel, words } from '../../analysis/words.ts'
import type { LanguageId } from '../../surface/types.ts'

/** An operation as the contract lists it. */
export interface ContractOperation {
  name: string
  kind: Exclude<OperationKind, 'custom'>
  by?: string[]
}

export interface CrudContract {
  language: string
  services: { name: string; operations: ContractOperation[] }[]
}

export type ContractRead =
  { ok: true; contract: CrudContract } | { ok: false; error: 'notJson' | 'notContract' | 'newerVersion' | 'language'; language?: string }

const KINDS = new Set(['create', 'get', 'list', 'update', 'delete', 'find', 'listByParent', 'link', 'unlink'])

/**
 * Reads a `crud-contract.json` of version 1.
 *
 * @param language The language of the code it goes with: a contract of another one is refused.
 */
export function readCrudContract(text: string, language: LanguageId | null): ContractRead {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { ok: false, error: 'notJson' }
  }
  const data = value as { format?: unknown; version?: unknown; stack?: { language?: unknown }; services?: unknown }
  if (typeof data !== 'object' || data === null || data.format !== 'crud-contract' || !Array.isArray(data.services))
    return { ok: false, error: 'notContract' }
  if (typeof data.version !== 'number' || data.version > 1) return { ok: false, error: 'newerVersion' }
  const contractLanguage = typeof data.stack?.language === 'string' ? data.stack.language : ''
  if (language && contractLanguage !== language) return { ok: false, error: 'language', language: contractLanguage }
  const services = (data.services as { name?: unknown; operations?: unknown }[])
    .filter((service) => typeof service.name === 'string' && Array.isArray(service.operations))
    .map((service) => ({
      name: service.name as string,
      operations: (service.operations as { name?: unknown; kind?: unknown; by?: unknown }[])
        .filter((operation) => typeof operation.name === 'string' && typeof operation.kind === 'string' && KINDS.has(operation.kind))
        .map((operation): ContractOperation => {
          const read: ContractOperation = { name: operation.name as string, kind: operation.kind as ContractOperation['kind'] }
          if (Array.isArray(operation.by)) read.by = operation.by.filter((field): field is string => typeof field === 'string')
          return read
        }),
    }))
  return { ok: true, contract: { language: contractLanguage, services } }
}

/** How many operations of the code the contract made sure of. */
export interface ContractApplied {
  analysis: SurfaceAnalysis
  matched: number
}

/**
 * The analysis with what the contract says: the operations it lists get its kind, `exact`, with the
 * contract as their reason. The rest of the analysis is kept as the code gave it.
 */
export function applyCrudContract(analysis: SurfaceAnalysis, contract: CrudContract): ContractApplied {
  let matched = 0
  const components = analysis.components.map((item) => {
    const service = contract.services.find((candidate) => candidate.name === item.component.name)
    if (!service) return item
    const fields = item.resource?.type?.fields.map((field) => field.name) ?? []
    const operations = item.operations.map((operation) => {
      const listed = service.operations.find((candidate) => candidate.name === operation.operation.name)
      if (!listed) return operation
      matched++
      // `by` gives column names (`category_id`); the entity names them its way (`categoryId`)
      const by = listed.by?.map((column) => fields.find((field) => camel(words(field)) === camel(words(column))) ?? column)
      const applied = { ...operation, kind: listed.kind, confidence: 'exact' as const, reasons: [{ code: 'contract' as const }] }
      if (by && by.length > 0) return { ...applied, by }
      const { by: _, ...rest } = applied
      return rest
    })
    return { ...item, operations }
  })
  const waits = (confidence: string) => confidence === 'review' || confidence === 'conflict'
  let pending = 0
  for (const { resource, operations } of components) {
    if (resource && waits(resource.confidence)) pending++
    if (resource?.key && waits(resource.key.confidence)) pending++
    pending += operations.filter((operation) => waits(operation.confidence)).length
  }
  return { analysis: { components, pending }, matched }
}
