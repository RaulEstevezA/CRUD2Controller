/**
 * The English texts every generator writes in the code: what each controller method does and the `TODO`s it
 * keeps. Written once so the five languages say the same; each generator only puts them in its comments.
 */
import { singular, words } from '../analysis/words.ts'
import type { ControllerPlan, MethodPlan, Todo } from './plan.ts'

/** A resource name in words for a sentence: `OrderLine` gives `order line`. */
export function resourceText(controller: ControllerPlan): string {
  return controller.resource ? words(controller.resource.name).join(' ') : words(controller.component.name).join(' ')
}

/** A noun with its article: `a product`, `an order`. */
export const article = (text: string) => `${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`

/** The plural of the last word: `order line` gives `order lines`, `category` gives `categories`. */
export function plural(text: string): string {
  if (/[^aeiou]y$/.test(text)) return `${text.slice(0, -1)}ies`
  if (/(s|sh|ch|x|z)$/.test(text)) return `${text}es`
  return `${text}s`
}

/** The fields a method looks rows up by, as a sentence: `category id and status`. */
function byText(method: MethodPlan): string {
  const by = method.by.length > 0 ? method.by : method.call.parameters.map((parameter) => parameter.name)
  return by.map((field) => words(field).join(' ')).join(' and ')
}

/**
 * What a controller method does, in one sentence, without the call it makes.
 *
 * @param notFound The name of the error raised when nothing is found, for `get` and `find`.
 */
export function describeMethod(controller: ControllerPlan, method: MethodPlan, notFound: string): string {
  const one = resourceText(controller)
  const many = plural(one)
  const missing = method.notFound ? `; ${notFound} when there is none` : ''
  switch (method.kind) {
    case 'create':
      return `Creates ${article(one)}.`
    case 'get':
      return `The ${one} with this key${missing}.`
    case 'find':
      return `The ${one} with this ${byText(method)}${missing}.`
    case 'list':
      return method.by.length > 0 ? `The ${many} with this ${byText(method)}.` : `The ${many}.`
    case 'listByParent':
      return `The ${many} with this ${byText(method)}.`
    case 'update':
      return `Changes ${article(one)}.`
    case 'delete':
      return `Deletes ${article(one)}.`
    case 'link':
      return `Links ${article(one)} to ${article(words(method.call.name).slice(1).map(singular).join(' '))}.`
    case 'unlink':
      return `Removes the link between ${article(one)} and ${article(words(method.call.name).slice(1).map(singular).join(' '))}.`
    case 'custom':
      return method.pending ? `Passed on as it is: what it does waits for review.` : `An operation of its own of the ${one}.`
  }
}

/** The text of a `TODO`, without the comment marker. */
export function todoText(todo: Todo, method: MethodPlan): string {
  switch (todo.code) {
    case 'pending':
      return `TODO: confirm what ${method.call.name} does in CRUD2Controller's design: it reads as ${todo.proposed} (${todo.state}). Until then the call is passed on as it is.`
    case 'noService':
      return 'TODO: there is no service: the checks and the transaction of this write belong in one.'
    case 'inputField':
      return `TODO: ${todo.field} gets no value: the request has no field for it.`
    case 'outputField':
      return `TODO: ${todo.field} gets no value: the entity has no field for it.`
  }
}
