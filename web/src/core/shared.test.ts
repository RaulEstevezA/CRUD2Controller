/**
 * The cases in shared/test-cases/calls/, which the desktop version's tests read too (shared/README.md):
 * each `<module>.<function>.json` holds the arguments of a core function and the result it must give.
 *
 * `UPDATE_SHARED=1 npx vitest run src/core/shared.test.ts` writes the results again from what the web
 * version does now; the desktop version then has to match them.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readCrud, type CrudInput } from '../app/crudInput.ts'
import { analyzeSurface } from './analysis/analyze.ts'
import { resultShape } from './analysis/shape.ts'
import { singular, words } from './analysis/words.ts'
import { buildDesign, type DesignEdits } from './design/design.ts'
import { detectLanguage, LANGUAGES, readSurface } from './importers/code/registry.ts'
import { generateProject } from './generators/registry.ts'
import type { GenerationSettings } from './generators/settings.ts'

// Tests run from web/
const FOLDER = resolve(process.cwd(), '../shared/test-cases/calls')
const UPDATE = process.env.UPDATE_SHARED === '1'

// oxlint-disable-next-line no-explicit-any
type AnyFunction = (...args: any[]) => unknown

/**
 * From the input of the CRUD pane to the generated files, as both versions run it: read, analyse, apply
 * the edits, plan and write. The result keeps what each stage decided, so a difference says where it is.
 */
function generate(input: CrudInput, edits: DesignEdits, settings: GenerationSettings) {
  const read = readCrud(input)
  if (read.state !== 'read' || !read.result.ok || !read.analysis) return { read: read.state === 'read' ? read.result : null, files: [] }
  const design = buildDesign(read.analysis, edits)
  const objects = read.objects.state === 'read' ? { matches: read.objects.matches, file: read.objects.file } : null
  const mapper = read.mapper.state === 'read' ? read.mapper.file : null
  const project = generateProject({ surface: read.result.surface, design, objects, mapper, settings })
  return {
    operations: design.components.map((item) => ({
      component: item.component.name,
      resource: item.analysis.resource?.name ?? null,
      operations: item.operations.map((operation) => [operation.id, operation.kind, operation.state, operation.included]),
    })),
    pending: design.pending,
    files: project?.files ?? [],
  }
}

/** Every function with shared cases, by `<module>.<function>`. */
const SHARED_FUNCTIONS: Record<string, AnyFunction> = {
  'words.words': words,
  'words.singular': singular,
  'shape.resultShape': resultShape,
  'registry.detectLanguage': (text: string) => detectLanguage(text)?.id ?? null,
  'registry.readSurface': readSurface,
  'analyze.analyzeSurface': analyzeSurface,
  'design.buildDesign': (surface, edits) => {
    const read = readSurface(surface.sources, surface.language)
    return read.ok ? buildDesign(analyzeSurface(read.surface), edits) : null
  },
  'pipeline.generate': generate,
}

/** What JSON keeps of a value: the files hold JSON, so `undefined` keys disappear as they do there. */
const asJson = (value: unknown): unknown => JSON.parse(JSON.stringify(value === undefined ? null : value))

const writeJson = (path: string, value: unknown) => writeFileSync(path, `${JSON.stringify(value, null, 1)}\n`)

describe('shared vocabularies', () => {
  // What each language says about components is data: the desktop version reads this same file
  it('vocabularies', () => {
    const path = resolve(process.cwd(), '../shared/vocabularies.json')
    const vocabularies = Object.fromEntries(LANGUAGES.map((language) => [language.id, language.vocabulary]))
    if (UPDATE) return writeJson(path, vocabularies)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(asJson(vocabularies))
  })
})

describe('shared calls', () => {
  for (const file of readdirSync(FOLDER).filter((name) => name.endsWith('.json'))) {
    const name = file.slice(0, -'.json'.length)
    it(name, () => {
      const fn = SHARED_FUNCTIONS[name]
      expect(fn, `no function for ${file}`).toBeDefined()
      const path = join(FOLDER, file)
      const cases: { args: unknown[]; result: unknown }[] = JSON.parse(readFileSync(path, 'utf8'))
      const results = cases.map((item) => asJson(fn(...item.args)))
      if (UPDATE)
        return writeJson(
          path,
          cases.map((item, index) => ({ args: item.args, result: results[index] })),
        )
      cases.forEach((item, index) => expect(results[index], `${name} #${index}`).toEqual(item.result))
    })
  }
})
