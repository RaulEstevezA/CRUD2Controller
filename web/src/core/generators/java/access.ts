/**
 * How the generated Java code reads a field of an object and builds an object from values: through a
 * record's accessors and constructor, a class's getters and setters, or its public fields. What the type
 * does not let read or set is left to the user with a `TODO`, never forced.
 */
import type { FieldDecl, TypeDecl } from '../../code/declarations.ts'
import { LINE_WIDTH } from '../text.ts'

const capital = (name: string) => name[0].toUpperCase() + name.slice(1)

const simple = (name: string) => name.split('.').pop()!

/** The same type by its simple name, which is all a value can be passed by without a conversion. */
export const sameType = (a: FieldDecl, b: FieldDecl) => !!a.type && !!b.type && simple(a.typeText) === simple(b.typeText)

/** The expression that reads a field of `variable`, or `null` when the type does not let it be read. */
export function readField(type: TypeDecl, variable: string, field: FieldDecl): string | null {
  if (type.kind === 'record') return `${variable}.${field.name}()`
  const getter = type.methods.find(
    (method) =>
      !method.private &&
      !method.static &&
      method.parameters.length === 0 &&
      (method.name === `get${capital(field.name)}` || (method.name === `is${capital(field.name)}` && field.typeText === 'boolean')),
  )
  if (getter) return `${variable}.${getter.name}()`
  return field.public ? `${variable}.${field.name}` : null
}

/** The statement that sets a field of `variable`, or `null` when the type does not let it be set. */
function writeField(type: TypeDecl, variable: string, field: FieldDecl, value: string): string | null {
  const setter = type.methods.find(
    (method) => !method.private && !method.static && method.name === `set${capital(field.name)}` && method.parameters.length === 1,
  )
  if (setter) return `${variable}.${setter.name}(${value});`
  return field.public ? `${variable}.${field.name} = ${value};` : null
}

/** `Type variable = new Type(args);`, one argument per line when it does not fit in one, inside a method. */
function construction(type: TypeDecl, variable: string, args: string[]): string[] {
  const line = `${type.name} ${variable} = new ${type.name}(${args.join(', ')});`
  // Eight spaces of the method body come before it
  if (line.length + 8 <= LINE_WIDTH || args.length < 2) return [line]
  return [
    `${type.name} ${variable} = new ${type.name}(`,
    ...args.map((arg, index) => `        ${arg}${index < args.length - 1 ? ',' : ''}`),
    ');',
  ]
}

/** The value of a type when there is nothing to put in it. */
function emptyValue(field: FieldDecl): string {
  if (/^(int|long|short|byte|double|float|char)$/.test(field.typeText)) return '0'
  if (field.typeText === 'boolean') return 'false'
  return 'null'
}

/**
 * The statements that build an object of `type` in `variable` from some values, by field name.
 *
 * @param values The expression of each field; a field without one gets nothing, with a `TODO` the caller writes.
 * @returns The statements, and the fields that could not be set although they had a value.
 */
export function buildObject(type: TypeDecl, variable: string, values: Map<string, string>): { lines: string[]; unset: string[] } {
  const fields = type.fields.filter((field) => !field.static)
  if (type.kind === 'record') {
    const args = fields.map((field) => values.get(field.name) ?? emptyValue(field))
    return { lines: construction(type, variable, args), unset: [] }
  }
  // A constructor that takes every field by name builds it at once
  const constructors = type.methods.filter((method) => method.constructor && !method.private)
  const full = constructors.find(
    (constructor) =>
      constructor.parameters.length > 0 &&
      constructor.parameters.every((parameter) => fields.some((field) => field.name === parameter.name)),
  )
  if (full && !constructors.some((constructor) => constructor.parameters.length === 0)) {
    const args = full.parameters.map(
      (parameter) => values.get(parameter.name) ?? emptyValue(fields.find((field) => field.name === parameter.name)!),
    )
    return { lines: construction(type, variable, args), unset: [] }
  }
  const lines = [`${type.name} ${variable} = new ${type.name}();`]
  const unset: string[] = []
  for (const field of fields) {
    const value = values.get(field.name)
    if (value === undefined) continue
    const statement = writeField(type, variable, field, value)
    if (statement) lines.push(statement)
    else unset.push(field.name)
  }
  return { lines, unset }
}

/**
 * The statements that build an object and return it: `return new Type(...)` when it is built at once, else
 * the statements and `return variable;`.
 */
export function returnObject(type: TypeDecl, variable: string, built: { lines: string[] }): string[] {
  const declaration = `${type.name} ${variable} = new `
  const atOnce = built.lines[0].startsWith(declaration) && !built.lines.some((line) => line.startsWith(`${variable}.`))
  if (!atOnce) return [...built.lines, `return ${variable};`]
  return [`return new ${built.lines[0].slice(declaration.length)}`, ...built.lines.slice(1)]
}
