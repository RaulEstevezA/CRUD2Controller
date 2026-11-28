/**
 * The `crud-contract.json` DB2CRUD writes next to a generated project (docs/interoperability.md). It says what
 * each operation of each service is, so nothing has to be guessed about them: every operation it lists is
 * `exact`. It does not give the signatures of the operations (decision 6), so it goes with the code: the
 * code gives what each operation takes and returns, the contract what it is.
 *
 * Services and operations are matched by name. Since 2026-11-28 a contract also says the entity and the key
 * of each service and the fields of `by` (`entity`, `key`, `byFields`): they make the resource, the key and
 * the fields `exact`. A contract written before lacks them, and then the fields of `by` (column names) are
 * matched by their words, as DB2CRUD names them; anything that does not match keeps what the code gave.
 */
import type { SurfaceAnalysis } from '../../analysis/analyze.ts'
import type { DomainError, DomainErrorKind, OperationAnalysis, OperationKind, UpdateStyle } from '../../analysis/operations.ts'
import type { ResourceInfo } from '../../analysis/resource.ts'
import { camel, words } from '../../analysis/words.ts'
import type { LanguageId } from '../../surface/types.ts'

/** An operation as the contract lists it. */
export interface ContractOperation {
  name: string
  kind: Exclude<OperationKind, 'custom'>
  /** The columns it looks rows up by, as the database names them */
  by?: string[]
  /** The same columns as fields of the entity, when the contract says them */
  byFields?: string[]
  /** The domain errors it raises */
  errors?: DomainErrorKind[]
}

/** A service as the contract lists it: its entity and key when the contract says them. */
export interface ContractService {
  name: string
  entity?: string
  key?: string[]
  operations: ContractOperation[]
}

export interface CrudContract {
  language: string
  services: ContractService[]
  /** The types of the domain errors, by kind */
  errors: DomainError[]
  /** How each update type takes its changes, by type name */
  updates: Record<string, UpdateStyle>
}

/** A type name without its package or namespace. */
const simpleName = (name: string) => name.split(/[.\\]/).pop()!

/** The strings of a list, or nothing when it is not one. */
const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined

export type ContractRead =
  { ok: true; contract: CrudContract } | { ok: false; error: 'notJson' | 'notContract' | 'newerVersion' | 'language'; language?: string }

const KINDS = new Set(['create', 'get', 'list', 'update', 'delete', 'find', 'listByParent', 'link', 'unlink'])
const ERROR_KINDS = new Set<string>(['notFound', 'conflict', 'validation'])
const UPDATE_STYLES = new Set<string>(['patch', 'optional', 'full', 'partial'])

/** The error kinds of a list, or nothing when it is not one. */
const errorKinds = (value: unknown): DomainErrorKind[] | undefined =>
  strings(value)?.filter((item): item is DomainErrorKind => ERROR_KINDS.has(item))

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
  const data = value as {
    format?: unknown
    version?: unknown
    stack?: { language?: unknown }
    services?: unknown
    errors?: unknown
    types?: unknown
  }
  if (typeof data !== 'object' || data === null || data.format !== 'crud-contract' || !Array.isArray(data.services))
    return { ok: false, error: 'notContract' }
  if (typeof data.version !== 'number' || data.version > 1) return { ok: false, error: 'newerVersion' }
  const contractLanguage = typeof data.stack?.language === 'string' ? data.stack.language : ''
  if (language && contractLanguage !== language) return { ok: false, error: 'language', language: contractLanguage }
  const services = (data.services as { name?: unknown; entity?: unknown; key?: unknown; operations?: unknown }[])
    .filter((service) => typeof service.name === 'string' && Array.isArray(service.operations))
    .map((service): ContractService => {
      const read: ContractService = {
        name: service.name as string,
        operations: (service.operations as { name?: unknown; kind?: unknown; by?: unknown; byFields?: unknown; errors?: unknown }[])
          .filter((operation) => typeof operation.name === 'string' && typeof operation.kind === 'string' && KINDS.has(operation.kind))
          .map((operation): ContractOperation => {
            const listed: ContractOperation = { name: operation.name as string, kind: operation.kind as ContractOperation['kind'] }
            const by = strings(operation.by)
            if (by) listed.by = by
            const byFields = strings(operation.byFields)
            if (byFields) listed.byFields = byFields
            const errors = errorKinds(operation.errors)
            if (errors) listed.errors = errors
            return listed
          }),
      }
      if (typeof service.entity === 'string') read.entity = service.entity
      const key = strings(service.key)
      if (key && key.length > 0) read.key = key
      return read
    })
  const errors = (Array.isArray(data.errors) ? (data.errors as { kind?: unknown; name?: unknown; module?: unknown }[]) : [])
    .filter((error) => typeof error.kind === 'string' && ERROR_KINDS.has(error.kind) && typeof error.name === 'string')
    .map((error): DomainError => ({
      kind: error.kind as DomainErrorKind,
      name: error.name as string,
      module: typeof error.module === 'string' ? error.module : '',
    }))
  const updates: Record<string, UpdateStyle> = {}
  for (const type of Array.isArray(data.types) ? (data.types as { name?: unknown; updates?: unknown }[]) : [])
    if (typeof type.name === 'string' && typeof type.updates === 'string' && UPDATE_STYLES.has(type.updates))
      updates[type.name] = type.updates as UpdateStyle
  return { ok: true, contract: { language: contractLanguage, services, errors, updates } }
}

/**
 * The resource of a component with what the contract says of its service: the entity it names makes the
 * resource `exact` when the code found the same one, and the key it names makes the key `exact`. An entity
 * the code did not find is left alone: the code is what the controllers are written on.
 */
function withContract(resource: ResourceInfo | null, service: ContractService): ResourceInfo | null {
  if (!resource || !service.entity || service.entity !== resource.name) return resource
  const sure: ResourceInfo = { ...resource, confidence: 'exact', reason: 'contract' }
  if (!service.key) return sure
  const fields = service.key
  // The type of a key of one field is that field's; a key of several keeps what the code gave, if anything
  const field = fields.length === 1 ? resource.type?.fields.find((candidate) => candidate.name === fields[0]) : undefined
  const type = field?.type ?? resource.key?.type ?? null
  return { ...sure, key: { fields, type, confidence: 'exact', reason: 'contract' } }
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
    const resource = withContract(item.resource, service)
    const fields = resource?.type?.fields.map((field) => field.name) ?? []
    const operations = item.operations.map((operation) => {
      const listed = service.operations.find((candidate) => candidate.name === operation.operation.name)
      if (!listed) return operation
      matched++
      // `byFields` names the fields of the entity; a contract without it gives column names (`category_id`),
      // which the entity names its way (`categoryId`)
      const by =
        listed.byFields && listed.byFields.length === listed.by?.length
          ? listed.byFields
          : listed.by?.map((column) => fields.find((field) => camel(words(field)) === camel(words(column))) ?? column)
      const applied: OperationAnalysis = { ...operation, kind: listed.kind, confidence: 'exact', reasons: [{ code: 'contract' }] }
      delete applied.by
      if (by && by.length > 0) applied.by = by
      // The errors it raises, with the type that carries each one; a kind without a type is left out
      const errors = (listed.errors ?? [])
        .map((kind) => contract.errors.find((error) => error.kind === kind))
        .filter((error): error is DomainError => error !== undefined)
      if (errors.length > 0) applied.errors = errors
      // An update says how it takes its changes through the type it receives
      if (listed.kind === 'update') {
        const style = operation.operation.parameters
          .map((parameter) => (parameter.type ? contract.updates[simpleName(parameter.type.name)] : undefined))
          .find((found) => found !== undefined)
        if (style) applied.updates = style
      }
      return applied
    })
    return { ...item, resource, operations }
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
