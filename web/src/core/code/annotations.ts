/**
 * Reading of annotations and decorators written with `@` (Java, TypeScript, Python, PHP docblocks aside),
 * shared by the code readers. Arguments are kept as written: what they mean is decided later.
 */
import type { Annotation } from './declarations.ts'
import type { Cursor } from './lexer.ts'

/**
 * Reads `@Name`, `@pkg.Name` or `@Name(args)` at the cursor.
 *
 * @param cursor Positioned on `@`.
 * @param source The whole text, to keep the arguments as written.
 * @returns The annotation, or `null` (and the cursor unmoved) when `@` is not followed by a name.
 */
export function readAtAnnotation(cursor: Cursor, source: string): Annotation | null {
  if (!cursor.is('@') || !cursor.isIdent(1)) return null
  cursor.next()
  let name = cursor.next().value
  while (cursor.is('.') && cursor.isIdent(1)) {
    cursor.next()
    name += `.${cursor.next().value}`
  }
  if (!cursor.is('(')) return { name }
  const start = cursor.index
  cursor.skipGroup()
  const text = cursor.textBetween(source, start, cursor.index)
  return { name, args: text.slice(1, -1).trim() }
}
