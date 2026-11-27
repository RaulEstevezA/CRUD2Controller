/**
 * The controller design: the analysis with the user's edits applied. Edits are immutable values kept apart
 * from the analysis, by component and operation name, so they survive a change of the code that keeps
 * those names, and undo and redo only need to keep the previous edits.
 */
import type { SurfaceAnalysis } from '../analysis/analyze.ts'
import type { Confidence } from '../analysis/confidence.ts'
import type { OperationAnalysis, OperationKind } from '../analysis/operations.ts'
import type { CrudComponent, Operation } from '../surface/types.ts'

/** What the user changed of one operation. */
export interface OperationEdit {
  kind?: OperationKind
  included?: boolean
  /** A proposal in review or in conflict the user accepted as it is */
  confirmed?: boolean
}

/** Every edit: operations by component name and operation id, and the resources the user confirmed. */
export interface DesignEdits {
  operations: Record<string, Record<string, OperationEdit>>
  /** Components whose resource, in review, the user accepted */
  confirmedResources: string[]
}

export const NO_EDITS: DesignEdits = { operations: {}, confirmedResources: [] }

/** An operation as the design shows and generates it. */
export interface DesignOperation {
  id: string
  analysis: OperationAnalysis
  kind: OperationKind
  /** `manual` once the user changed or confirmed it */
  state: Confidence | 'manual'
  included: boolean
  edited: boolean
}

export interface DesignComponent {
  component: CrudComponent
  analysis: SurfaceAnalysis['components'][number]
  /** The resource's confidence, `manual` once the user confirmed it; `null` without a resource */
  resourceState: Confidence | 'manual' | null
  operations: DesignOperation[]
}

export interface Design {
  components: DesignComponent[]
  /** Proposals still in review or in conflict among the included operations, plus resources and keys */
  pending: number
  /** Whether anything differs from what was detected */
  edited: boolean
}

/** Identifies an operation among its overloads: `findAll(Sort)` and `findAll(Pageable)` are two. */
export function operationId(operation: Operation): string {
  // Without a type (Python without hints), the parameter's name tells it apart
  return `${operation.name}(${operation.parameters.map((parameter) => parameter.typeText || parameter.name).join(', ')})`
}

/** Kinds a framework interface gives that a controller usually offers: one of each, unless the user wrote it. */
const BASIC_KINDS: OperationKind[] = ['create', 'get', 'list', 'delete']

/** The usual operation of each basic kind in the frameworks, preferred in this order (lower case). */
const PREFERRED: Record<string, string[]> = {
  create: ['save', 'persist', 'insert', 'add', 'addasync', 'create'],
  get: ['findbyid', 'getbyidasync', 'getbyid', 'findone', 'findonebyid', 'find', 'get'],
  list: ['findall', 'listall', 'listasync', 'all', 'list', 'find'],
  delete: ['deletebyid', 'delete', 'deleteasync', 'remove'],
}

/** Which inherited operations are included before any edit: the usual one of each basic kind not declared. */
function defaultInherited(operations: OperationAnalysis[]): Set<OperationAnalysis> {
  const declaredKinds = new Set(operations.filter((item) => item.operation.origin === 'declared').map((item) => item.kind))
  const chosen = new Set<OperationAnalysis>()
  for (const kind of BASIC_KINDS) {
    if (declaredKinds.has(kind)) continue
    const candidates = operations.filter((item) => item.operation.origin === 'inherited' && item.kind === kind)
    const rank = (item: OperationAnalysis) => {
      const at = PREFERRED[kind].indexOf(item.operation.name.toLowerCase())
      // Unknown names last; among equals, fewer parameters (`findAll()` before `findAll(Sort)`)
      return (at < 0 ? 100 : at) * 10 + item.operation.parameters.length
    }
    const best = candidates.sort((a, b) => rank(a) - rank(b))[0]
    if (best) chosen.add(best)
  }
  return chosen
}

const waits = (state: Confidence | 'manual') => state === 'review' || state === 'conflict'

/** Applies the edits to the analysis. */
export function buildDesign(analysis: SurfaceAnalysis, edits: DesignEdits): Design {
  let pending = 0
  let edited = false
  const components = analysis.components.map((item): DesignComponent => {
    const componentEdits = edits.operations[item.component.name] ?? {}
    const inherited = defaultInherited(item.operations)
    const resourceConfirmed = edits.confirmedResources.includes(item.component.name)
    const resourceState = item.resource
      ? resourceConfirmed && waits(item.resource.confidence)
        ? 'manual'
        : item.resource.confidence
      : null
    if (resourceState && waits(resourceState)) pending++
    if (resourceState === 'manual') edited = true
    if (item.resource?.key && waits(item.resource.key.confidence)) pending++
    const operations = item.operations.map((operation): DesignOperation => {
      const id = operationId(operation.operation)
      const edit = componentEdits[id] ?? {}
      const kind = edit.kind ?? operation.kind
      const included = edit.included ?? (operation.operation.origin === 'declared' || inherited.has(operation))
      const changed = (edit.kind !== undefined && edit.kind !== operation.kind) || edit.confirmed === true
      const isEdited =
        changed ||
        (edit.included !== undefined && edit.included !== (operation.operation.origin === 'declared' || inherited.has(operation)))
      const state: DesignOperation['state'] = changed ? 'manual' : operation.confidence
      if (included && waits(state)) pending++
      if (isEdited) edited = true
      return { id, analysis: operation, kind, state, included, edited: isEdited }
    })
    return { component: item.component, analysis: item, resourceState, operations }
  })
  return { components, pending, edited }
}

/** A new set of edits with one operation changed. */
export function editOperation(edits: DesignEdits, component: string, id: string, change: OperationEdit): DesignEdits {
  const current = edits.operations[component]?.[id] ?? {}
  return { ...edits, operations: { ...edits.operations, [component]: { ...edits.operations[component], [id]: { ...current, ...change } } } }
}

/** A new set of edits with the resource of a component confirmed. */
export function confirmResource(edits: DesignEdits, component: string): DesignEdits {
  return edits.confirmedResources.includes(component) ? edits : { ...edits, confirmedResources: [...edits.confirmedResources, component] }
}
