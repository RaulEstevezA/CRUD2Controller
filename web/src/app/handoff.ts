/**
 * The CRUD another tool handed over, as the input of the CRUD pane: the code as if it had been pasted, the
 * contract in its section and who sent it (personal_web_style patterns/tool-continuity.md). It is read and
 * validated like any other input.
 */
import { crudOfHandoff, senderName, takeIncoming, type CrudHandoff } from '../core/importers/handoff/crudHandoff.ts'
import { EMPTY_INPUT, type CrudInput } from './crudInput.ts'

/** The input of a handoff. */
export function inputFromHandoff(handoff: CrudHandoff): CrudInput {
  const { language, text } = crudOfHandoff(handoff)
  return { ...EMPTY_INPUT, text, language: language ?? 'auto', contract: handoff.contract, receivedFrom: senderName(handoff.from) }
}

let incomingAtStart: CrudInput | null | undefined

/**
 * The CRUD left in sessionStorage by another tool before the page opened. Read once per page, also when React
 * renders twice in development: the handoff is removed as soon as it is read.
 */
export function takeAtStart(storage: Pick<Storage, 'getItem' | 'removeItem'> | null = globalThis.sessionStorage ?? null): CrudInput | null {
  if (incomingAtStart === undefined) {
    const handoff = storage ? takeIncoming(storage) : null
    incomingAtStart = handoff ? inputFromHandoff(handoff) : null
  }
  return incomingAtStart
}

/** Forgets what was taken at start, so each test starts as a new page. */
export function resetTakenAtStart(): void {
  incomingAtStart = undefined
}
