/**
 * Registry of the generators (Registry pattern), one per language, and the single entry point of the
 * generation stage: from the design to the files to add to the user's project.
 */
import type { CodeFile } from '../code/declarations.ts'
import type { Design } from '../design/design.ts'
import type { GeneratedFile } from '../export/files.ts'
import type { ObjectMatch } from '../objects/match.ts'
import type { CrudSurface, LanguageId } from '../surface/types.ts'
import { csharpGenerator } from './csharp/index.ts'
import { javaGenerator } from './java/index.ts'
import { phpGenerator } from './php/index.ts'
import { pythonGenerator } from './python/index.ts'
import { typescriptGenerator } from './typescript/index.ts'
import { planProject, type ProjectPlan } from './plan.ts'
import type { GenerationSettings } from './settings.ts'
import type { Generator } from './types.ts'
import { controllerNotes } from './notes.ts'
import { controllerContract } from '../contract/controllerContract.ts'

export const GENERATORS: readonly Generator[] = [pythonGenerator, typescriptGenerator, javaGenerator, csharpGenerator, phpGenerator]

/** The generator of a language, or `null` while it is not written. */
export const generatorOf = (language: LanguageId): Generator | null =>
  GENERATORS.find((generator) => generator.language === language) ?? null

export interface ProjectInput {
  surface: CrudSurface
  design: Design
  /** The outside objects and the file they were read from, when the user gave them */
  objects: { matches: ObjectMatch[]; file: CodeFile & { name?: string } } | null
  settings: GenerationSettings
}

export interface GeneratedProject {
  plan: ProjectPlan
  files: GeneratedFile[]
}

/**
 * Plans and writes the controllers of a CRUD in its own language.
 *
 * @returns The plan and the files, or `null` when the language has no generator yet.
 */
export function generateProject({ surface, design, objects, settings }: ProjectInput): GeneratedProject | null {
  const generator = generatorOf(surface.language)
  if (!generator) return null
  // A container the language does not offer is not applied
  const usable = generator.containers.includes(settings.container) ? settings : { ...settings, container: 'none' as const }
  const plan = planProject({ surface, design, objects: objects?.matches ?? [], settings: usable })
  const input = { plan, surface, objects: objects?.file ?? null, settings: usable }
  const code = generator.generate(input)
  if (code.length === 0) return { plan, files: [] }
  // Every project gets its contract for Controller2API and its notes, the same in every language
  const naming = generator.naming(input)
  const notes = controllerNotes({ plan, files: code, naming, needs: generator.needs(usable), untested: generator.untested(plan) })
  return { plan, files: [...code, controllerContract(plan, surface, usable.container, naming), notes] }
}
