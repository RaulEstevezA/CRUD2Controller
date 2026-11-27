/**
 * `CONTROLLERS.md`, written next to the generated files: what was written and over what, what the user's
 * project needs to build and test it, the `TODO`s left and why some things were not written. The same for
 * every language; each generator gives its own lines.
 */
import type { ContractNaming } from '../contract/controllerContract.ts'
import type { GeneratedFile } from '../export/files.ts'
import type { ProjectPlan } from './plan.ts'
import { todoText } from './texts.ts'

export interface NotesInput {
  plan: ProjectPlan
  files: GeneratedFile[]
  naming: ContractNaming
  needs: string[]
  untested: { controller: string; reason: string }[]
}

/** Writes the notes of a generated project. */
export function controllerNotes({ plan, files, naming, needs, untested }: NotesInput): GeneratedFile {
  const todos = plan.controllers.flatMap((controller) =>
    controller.methods.flatMap((method) =>
      method.todos.map(
        (todo) => `- \`${naming.controller(controller).name}.${naming.method(method)}\`: ${todoText(todo, method).replace(/^TODO: /, '')}`,
      ),
    ),
  )
  const sections = [
    '# Controllers',
    '',
    `Written by CRUD2Controller: ${plan.controllers.length === 1 ? 'one controller' : `${plan.controllers.length} controllers`}, one per service, or per repository when no service manages its resource. They take what the caller gives, call the CRUD and return its result. They have nothing of HTTP: Controller2API puts the endpoints on top of them, reading \`controller-contract.json\`.`,
    '',
    '## Files',
    '',
    ...files.map((file) => `- \`${file.path}\``),
    '- `controller-contract.json`: the controllers as written, for Controller2API.',
    '',
    '## What the project needs',
    '',
    ...needs.map((line) => `- ${line}`),
  ]
  if (todos.length > 0) sections.push('', '## Left to you', '', 'Each one is a `TODO` in the code, where it applies.', '', ...todos)
  if (plan.behind.length > 0 || untested.length > 0) {
    sections.push('', '## Not written')
    if (plan.behind.length > 0)
      sections.push(
        '',
        ...plan.behind.map(
          (name) => `- No controller for \`${name}\`: a service manages its resource, and the controllers call the service.`,
        ),
      )
    if (untested.length > 0) sections.push('', ...untested.map((item) => `- No tests for \`${item.controller}\`: ${item.reason}`))
  }
  return { path: 'CONTROLLERS.md', content: `${sections.join('\n')}\n` }
}
