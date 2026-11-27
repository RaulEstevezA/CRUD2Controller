/**
 * Design pane: what the analysis recognized, one card per component: its role, its resource and key, and
 * what each operation does, with its confidence and why. What waits for the user is counted above the
 * cards (personal_web_style patterns/confidence-states.md).
 */
import type { CrudRead } from '../../app/crudInput.ts'
import type { ComponentAnalysis } from '../../core/analysis/analyze.ts'
import type { OperationAnalysis } from '../../core/analysis/operations.ts'
import { useI18n } from '../../i18n/useI18n.ts'
import { ConfidenceBadge } from '../common/ConfidenceBadge.tsx'
import { Pane } from '../common/Pane.tsx'
import './DesignPane.css'

const waits = (confidence: string) => confidence === 'review' || confidence === 'conflict'

export function DesignPane({ read }: { read: CrudRead }) {
  const { t } = useI18n()
  const analysis = read.state === 'read' ? read.analysis : null
  if (!analysis || analysis.components.length === 0)
    return (
      <Pane title={t.workspaceParts.design}>
        <p className="pane-empty">{t.designWaiting}</p>
      </Pane>
    )

  // Every proposal that waits, by component, to list it before the cards
  const pending = analysis.components.flatMap(({ component, operations }) =>
    operations.filter((operation) => waits(operation.confidence)).map((operation) => `${component.name}.${operation.operation.name}`),
  )
  return (
    <Pane title={t.workspaceParts.design}>
      <div className="design">
        {analysis.pending > 0 && (
          <details className="review-box">
            <summary>{t.pendingSummary(analysis.pending)}</summary>
            <ul>
              {pending.map((name) => (
                <li key={name} className="mono">
                  {name}
                </li>
              ))}
            </ul>
          </details>
        )}
        {analysis.components.map((item) => (
          <ComponentCard key={item.component.name} item={item} />
        ))}
      </div>
    </Pane>
  )
}

function ComponentCard({ item }: { item: ComponentAnalysis }) {
  const { t } = useI18n()
  const { component, resource, operations } = item
  // What the user wrote comes first; what a framework interface gives is folded under it
  const declared = operations.filter((operation) => operation.operation.origin === 'declared')
  const inherited = operations.filter((operation) => operation.operation.origin === 'inherited')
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
            <ConfidenceBadge confidence={resource.confidence} title={t.resourceReason[resource.reason]} />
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
      <OperationTable label={t.operationsLabel(component.name)} operations={declared} />
      {inherited.length > 0 && (
        <details className="design__inherited">
          <summary>{t.inheritedSummary(component.signal.kind === 'framework' ? component.signal.base : '', inherited.length)}</summary>
          <OperationTable
            label={t.inheritedSummary(component.signal.kind === 'framework' ? component.signal.base : '', inherited.length)}
            operations={inherited}
          />
        </details>
      )}
    </section>
  )
}

/** One row per operation: its name, what it does and how sure the reading is, with the reasons in the title. */
function OperationTable({ label, operations }: { label: string; operations: OperationAnalysis[] }) {
  const { t } = useI18n()
  if (operations.length === 0) return null
  return (
    <table className="design__operations" aria-label={label}>
      <tbody>
        {operations.map((operation) => (
          <tr key={`${operation.operation.name}(${operation.operation.parameters.map((parameter) => parameter.typeText).join(',')})`}>
            <td className="mono">{operation.operation.name}</td>
            <td>{t.kinds[operation.kind]}</td>
            <td>
              <ConfidenceBadge confidence={operation.confidence} title={operation.reasons.map(t.reason).join(' ')} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
