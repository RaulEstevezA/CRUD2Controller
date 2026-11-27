/**
 * Design pane: the proposed controllers, one card per component, which the user corrects before anything
 * is generated (personal_web_style patterns/preview-before-action.md, "Interpretación editable"). Each
 * operation can be left out, given another kind, or confirmed when it waits for review; every edit can be
 * undone, and Reset goes back to what was detected.
 */
import type { Design, DesignComponent, DesignOperation, OperationEdit } from '../../core/design/design.ts'
import type { OperationKind } from '../../core/analysis/operations.ts'
import type { ObjectMatch } from '../../core/objects/match.ts'
import type { History } from '../../hooks/useHistory.ts'
import { useI18n } from '../../i18n/useI18n.ts'
import { ConfidenceBadge } from '../common/ConfidenceBadge.tsx'
import { Pane } from '../common/Pane.tsx'
import './DesignPane.css'

const KINDS: OperationKind[] = ['create', 'get', 'list', 'update', 'delete', 'find', 'listByParent', 'link', 'unlink', 'custom']

const waits = (state: DesignOperation['state']) => state === 'review' || state === 'conflict'

interface DesignPaneProps {
  design: Design | null
  /** The outside objects and the components they relate to; empty without objects */
  objects: ObjectMatch[]
  /** How many objects wait for review, already counted in the pane's total */
  pendingObjects: number
  /** The objects Mapper's code converts: their fields get their values there */
  converted: ReadonlySet<string>
  history: Pick<History<unknown>, 'undo' | 'redo' | 'canUndo' | 'canRedo'>
  onEdit: (component: string, operation: string, change: OperationEdit) => void
  onConfirmResource: (component: string) => void
  onReset: () => void
}

export function DesignPane({ design, objects, pendingObjects, converted, history, onEdit, onConfirmResource, onReset }: DesignPaneProps) {
  const { t } = useI18n()
  const actions = (
    <>
      <button type="button" className="button" disabled={!history.canUndo} title={t.undoShortcut} onClick={history.undo}>
        {t.undo}
      </button>
      <button type="button" className="button" disabled={!history.canRedo} title={t.redoShortcut} onClick={history.redo}>
        {t.redo}
      </button>
      <button type="button" className="button" disabled={!design?.edited} onClick={onReset}>
        {t.reset}
      </button>
    </>
  )
  if (!design || design.components.length === 0)
    return (
      <Pane title={t.workspaceParts.design} actions={actions}>
        <p className="pane-empty">{t.designWaiting}</p>
      </Pane>
    )

  // Every operation that waits, by component, listed before the cards
  const pending = design.components.flatMap(({ component, operations }) =>
    operations
      .filter((operation) => operation.included && waits(operation.state))
      .map((operation) => `${component.name}.${operation.analysis.operation.name}`),
  )
  const waitingObjects = objects.filter(
    (match) =>
      match.component &&
      (match.confidence !== 'exact' || (!converted.has(match.object.name) && match.fields.some((field) => field.confidence !== 'exact'))),
  )
  const unrelated = objects.filter((match) => match.component === null)
  const total = design.pending + pendingObjects
  return (
    <Pane title={t.workspaceParts.design} actions={actions}>
      <div className="design">
        {total > 0 && (
          <details className="review-box">
            <summary>{t.pendingSummary(total)}</summary>
            <ul>
              {[...pending, ...waitingObjects.map((match) => match.object.name)].map((name) => (
                <li key={name} className="mono">
                  {name}
                </li>
              ))}
            </ul>
          </details>
        )}
        {unrelated.length > 0 && (
          <details className="review-box">
            <summary>{t.objectsWithoutResource(unrelated.length)}</summary>
            <ul>
              {unrelated.map((match) => (
                <li key={match.object.name} className="mono">
                  {match.object.name}
                </li>
              ))}
            </ul>
          </details>
        )}
        {design.components.map((item) => (
          <ComponentCard
            key={item.component.name}
            item={item}
            objects={objects.filter((match) => match.component === item.component.name)}
            converted={converted}
            onEdit={(operation, change) => onEdit(item.component.name, operation, change)}
            onConfirmResource={() => onConfirmResource(item.component.name)}
          />
        ))}
      </div>
    </Pane>
  )
}

interface ComponentCardProps {
  item: DesignComponent
  objects: ObjectMatch[]
  converted: ReadonlySet<string>
  onEdit: (operation: string, change: OperationEdit) => void
  onConfirmResource: () => void
}

function ComponentCard({ item, objects, converted, onEdit, onConfirmResource }: ComponentCardProps) {
  const { t } = useI18n()
  const { component, analysis, operations } = item
  const { resource } = analysis
  // What the user wrote comes first; what a framework interface gives is folded under it
  const declared = operations.filter((operation) => operation.analysis.operation.origin === 'declared')
  const inherited = operations.filter((operation) => operation.analysis.operation.origin === 'inherited')
  const base = component.signal.kind === 'framework' ? component.signal.base : ''
  return (
    <section className="design__card" aria-label={component.name}>
      <header className="design__card-header">
        <h3 className="design__name mono">{component.name}</h3>
        <span className="badge">{t.roles[component.role]}</span>
        <span className="design__signal">{t.signal(component.signal)}</span>
      </header>
      <p className="design__resource">
        <span className="design__label">{t.resourceLabel}</span>
        {resource ? (
          <>
            <span className="mono">{resource.name}</span>
            <ConfidenceBadge confidence={item.resourceState ?? resource.confidence} title={t.resourceReason[resource.reason]} />
            {item.resourceState !== null && waits(item.resourceState) && (
              <button type="button" className="button button--small" onClick={onConfirmResource}>
                {t.confirm}
              </button>
            )}
            <span className="design__label">{t.keyLabel}</span>
            {resource.key ? (
              <>
                <span className="mono">{resource.key.fields.join(', ') || resource.key.type?.name}</span>
                <ConfidenceBadge confidence={resource.key.confidence} title={t.keyReason[resource.key.reason]} />
              </>
            ) : (
              <span className="design__missing">{t.noKey}</span>
            )}
          </>
        ) : (
          <span className="design__missing">{t.noResource}</span>
        )}
      </p>
      {objects.length > 0 && (
        <ul className="design__objects" aria-label={t.objectsOf(component.name)}>
          {objects.map((match) => {
            // Mapper's code gives every field its value: none is left loose
            const byMapper = converted.has(match.object.name)
            const loose = byMapper ? [] : match.fields.filter((field) => field.target === null).map((field) => field.field)
            return (
              <li key={match.object.name}>
                <span className="mono">{match.object.name}</span>
                <span className="design__label">{t.directions[match.direction]}</span>
                <ConfidenceBadge confidence={loose.length > 0 && match.confidence === 'exact' ? 'review' : match.confidence} />
                {byMapper && <span className="design__label">{t.convertedByMapper}</span>}
                {loose.length > 0 && <span className="design__missing">{t.fieldsWithoutMatch(loose)}</span>}
              </li>
            )
          })}
        </ul>
      )}
      <OperationTable label={t.operationsLabel(component.name)} operations={declared} onEdit={onEdit} />
      {inherited.length > 0 && (
        <details className="design__inherited">
          <summary>{t.inheritedSummary(base, inherited.filter((operation) => operation.included).length, inherited.length)}</summary>
          <OperationTable label={t.inheritedLabel(base)} operations={inherited} onEdit={onEdit} />
        </details>
      )}
    </section>
  )
}

/** One row per operation: included or not, its name, what it does and how sure the reading is. */
function OperationTable({
  label,
  operations,
  onEdit,
}: {
  label: string
  operations: DesignOperation[]
  onEdit: (operation: string, change: OperationEdit) => void
}) {
  const { t } = useI18n()
  if (operations.length === 0) return null
  return (
    <table className="design__operations" aria-label={label}>
      <tbody>
        {operations.map((operation) => {
          const name = operation.analysis.operation.name
          return (
            <tr key={operation.id} className={operation.included ? undefined : 'design__excluded'}>
              <td className="design__include">
                <input
                  type="checkbox"
                  checked={operation.included}
                  aria-label={t.includeOperation(name)}
                  onChange={(event) => onEdit(operation.id, { included: event.target.checked })}
                />
              </td>
              <td className="mono" title={operation.id}>
                {name}
              </td>
              <td>
                <select
                  className={`select design__kind${operation.kind !== operation.analysis.kind ? ' design__kind--edited' : ''}`}
                  aria-label={t.kindOf(name)}
                  value={operation.kind}
                  onChange={(event) => onEdit(operation.id, { kind: event.target.value as OperationKind })}
                >
                  {KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {t.kinds[kind]}
                    </option>
                  ))}
                </select>
              </td>
              <td className="design__state">
                {waits(operation.state) && operation.included && (
                  <button type="button" className="button button--small" onClick={() => onEdit(operation.id, { confirmed: true })}>
                    {t.confirm}
                  </button>
                )}
                <ConfidenceBadge confidence={operation.state} title={operation.analysis.reasons.map(t.reason).join(' ')} />
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
