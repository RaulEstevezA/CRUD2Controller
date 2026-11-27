/**
 * Relates the objects a program shows outside (`ProductRequest`, `ProductResponse`) to the resources of its
 * components and their fields to the fields of the resource's type (decision 7, with DB2CRUD's rules).
 *
 * - An object goes to the component whose resource has its name without the words of its use: its service
 *   when there is one, as controllers call services; two services of one resource are a conflict.
 * - `Request`, `Input` and `Command` only go in; `Response` and `Output` only come out; others, both ways.
 * - A field matches by the same name, or the same words in another naming style (`createdAt` ↔ `created_at`).
 * - Several objects of one direction for one resource, or a field with no match, wait for review: the
 *   generated code leaves a `TODO`; transformations are Mapper's, nothing is guessed.
 */
import type { SurfaceAnalysis } from '../analysis/analyze.ts'
import type { Confidence } from '../analysis/confidence.ts'
import { resourceStem } from '../analysis/resource.ts'
import { camel, words } from '../analysis/words.ts'
import type { TypeDecl } from '../code/declarations.ts'

export type Direction = 'in' | 'out' | 'both'

export interface FieldMatch {
  /** The object's field */
  field: string
  /** The resource field it matches, or `null` */
  target: string | null
  confidence: Confidence
}

export interface ObjectMatch {
  object: TypeDecl
  direction: Direction
  /** The component whose resource the object is about; `null` when none matches */
  component: string | null
  confidence: Confidence
  fields: FieldMatch[]
}

const IN_WORDS = new Set(['request', 'input', 'command'])
const OUT_WORDS = new Set(['response', 'output'])

/** The direction a name says by its last words: `CreateProductRequest` goes in. */
export function directionOf(name: string): Direction {
  for (const word of words(name).reverse()) {
    if (IN_WORDS.has(word)) return 'in'
    if (OUT_WORDS.has(word)) return 'out'
  }
  return 'both'
}

/** A name in one style, to compare across styles. */
const normalized = (name: string) => camel(words(name))

/**
 * Relates each object to a component and its fields to the fields of the component's resource.
 *
 * @param objects The types read from the objects the user gave.
 * @param analysis The analysis of the CRUD, with the resource of each component.
 */
export function matchObjects(objects: TypeDecl[], analysis: SurfaceAnalysis): ObjectMatch[] {
  const matches = objects
    .filter((object) => object.kind !== 'enum')
    .map((object): ObjectMatch => {
      const direction = directionOf(object.name)
      const wanted = resourceStem(object.name)
      // `CreateProductRequest`: a verb before the resource is a use too
      const candidates = analysis.components.filter(({ resource }) => {
        if (!resource) return false
        const own = resourceStem(resource.name)
        return own === wanted || wanted.endsWith(` ${own}`)
      })
      // Controllers call the service when there is one: its repository is behind it
      const services = candidates.filter(({ component }) => component.role === 'service')
      const chosen = services.length > 0 ? services : candidates
      const target = chosen[0]
      if (!target) return { object, direction, component: null, confidence: 'none', fields: [] }
      const resourceFields = target.resource!.type?.fields.filter((field) => !field.static) ?? []
      const fields = object.fields
        .filter((field) => !field.static)
        .map((field): FieldMatch => {
          const found =
            resourceFields.find((candidate) => candidate.name === field.name) ??
            resourceFields.find((candidate) => normalized(candidate.name) === normalized(field.name))
          // Without the resource's type nothing can be checked: the field waits for review
          return { field: field.name, target: found?.name ?? null, confidence: found ? 'exact' : 'review' }
        })
      return { object, direction, component: target.component.name, confidence: chosen.length > 1 ? 'conflict' : 'exact', fields }
    })
  // Several objects of one direction for one component: which one is used is the user's choice
  for (const match of matches) {
    if (!match.component || match.confidence === 'conflict') continue
    const rivals = matches.filter(
      (other) =>
        other.component === match.component &&
        (other.direction === match.direction || other.direction === 'both' || match.direction === 'both'),
    )
    if (rivals.length > 1) match.confidence = 'review'
  }
  return matches
}
