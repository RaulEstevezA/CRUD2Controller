/**
 * The CRUD surface: the operations a program already has, whatever language or tool they come from. Every
 * importer produces it and every later stage reads it (docs/architecture.md, "CRUD surface").
 *
 * It describes signatures, not bodies: nothing in the user's methods is interpreted.
 */
import type { Annotation, ParameterDecl, SourceSpan, TypeDecl, TypeRef } from '../code/declarations.ts'

/** Languages CRUD2Controller reads and writes. */
export type LanguageId = 'python' | 'java' | 'csharp' | 'php' | 'typescript'

/** What a component is in the layers of the program. */
export type ComponentRole = 'service' | 'repository'

/** Why a type was taken as a component: the first signal that matched, to explain it to the user. */
export type RoleSignal =
  /** It extends an interface of the framework (`JpaRepository<T, ID>`) */
  | { kind: 'framework'; base: string }
  /** It carries an annotation of the role (`@Service`, `@Repository`) */
  | { kind: 'annotation'; annotation: string }
  /** Its name ends like the role (`ProductService`, `OrderRepository`) */
  | { kind: 'name'; suffix: string }

/** A method a component offers to its callers. */
export interface Operation {
  name: string
  parameters: ParameterDecl[]
  /** As declared, or with the generic arguments of the framework interface filled in */
  returns: TypeRef | null
  returnsText: string
  async: boolean
  throws: TypeRef[]
  annotations: Annotation[]
  /** Declared in the user's code, or inherited from a framework interface (`save` of `JpaRepository`) */
  origin: 'declared' | 'inherited'
  source: SourceSpan
}

/** A service or a repository. */
export interface CrudComponent {
  name: string
  module: string
  role: ComponentRole
  signal: RoleSignal
  /** The type as read */
  declaration: TypeDecl
  /** The known framework interface it extends, with its arguments (`JpaRepository<Product, Long>`) */
  base?: TypeRef
  operations: Operation[]
}

/** Everything an importer read: the components of the CRUD and the other types their signatures use. */
export interface CrudSurface {
  origin: 'code' | 'crud-contract'
  language: LanguageId
  components: CrudComponent[]
  /** DTOs, entities and enums: every read type that is not a component */
  types: TypeDecl[]
  /** Where each type and component was declared, by name, to import it from the generated code */
  locations: Record<string, TypeLocation>
  /** Every name the files import, as written (`java.util.Optional`), to import the same in the generated code */
  imports: string[]
  /**
   * Names the files import from modules, by name: the module as written and the file that imports it, to
   * resolve a relative module (`'../paging.js'`). Only for languages that import names (Python, TypeScript).
   */
  imported: Record<string, { module: string; file?: string }>
}

/** Where a type was declared: its package, namespace or module, and its file when the input names it. */
export interface TypeLocation {
  module: string
  file?: string
}
