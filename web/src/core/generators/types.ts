/**
 * Contract every language generator fulfils (Strategy pattern): it receives the plan, the CRUD it was made
 * from and the settings, and returns the files to add to the user's project. Generators take no decision of
 * their own: what each controller does is in the plan; they only spell it in their language.
 */
import type { CodeFile } from '../code/declarations.ts'
import type { GeneratedFile } from '../export/files.ts'
import type { CrudSurface, LanguageId } from '../surface/types.ts'
import type { ProjectPlan } from './plan.ts'
import type { ContainerId, GenerationSettings } from './settings.ts'

export interface GeneratorInput {
  plan: ProjectPlan
  surface: CrudSurface
  /** The file of the outside objects, when the user gave them: where they live, what they import, its name if known */
  objects: (CodeFile & { name?: string }) | null
  settings: GenerationSettings
}

export interface Generator {
  language: LanguageId
  /** The dependency containers it can register the controllers in; `none` first */
  containers: readonly ContainerId[]
  generate(input: GeneratorInput): GeneratedFile[]
}
