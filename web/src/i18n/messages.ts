/**
 * Interface texts in English and Spanish.
 *
 * `en` defines the shape of the texts; `es` must have exactly the same keys, which the `Messages` type
 * checks. To add a text, add it to both. Texts that depend on a value are functions.
 */

import type { WorkspacePart } from '../app/workspaceParts.ts'
import type { ReadErrorCode } from '../core/code/reader.ts'
import type { LanguageId } from '../core/surface/types.ts'
import type { ExampleId } from '../examples/index.ts'

/** A number with the language's thousands separator. */
const number = (locale: string) => (value: number) => value.toLocaleString(locale)
const en$ = number('en')
const es$ = number('es')

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

/** Languages of the interface, in the order the language switcher shows them. */
export const languages = ['en', 'es'] as const

export type Language = (typeof languages)[number]

const en = {
  languageLabel: 'Language',
  processedLocally: 'Processed locally',
  tagline: 'Generate the controllers of a program from the CRUD it already has',
  introDescription:
    'Paste or open your services or repositories, written by hand or by DB2CRUD. CRUD2Controller recognizes each operation, explains what it found and lets you change it, then writes one controller per service with its tests. Routes and HTTP are left for Controller2API.',
  privacyTitle: 'Your code stays with you',
  privacyPoints: [
    'Your code is read in this browser and never sent anywhere.',
    'It is analysed, never run.',
    'Nothing is applied when the reading is unsure: you decide.',
  ],
  examplesLabel: 'Try an example',
  examples: { shop: 'Online shop (Java)', library: 'Library (Python)' } satisfies Record<ExampleId, string>,
  exampleDescriptions: {
    shop: 'A Spring Data repository and a service with DTOs and an operation of its own',
    library: 'Protocols and services partly without type hints: some operations wait for review',
  } satisfies Record<ExampleId, string>,
  confirmReplace: 'The code in the CRUD pane will be replaced by the example. Continue?',
  linksLabel: 'Links',
  sourceCode: 'Source code',
  allTools: 'All tools',
  license: 'MIT License',
  workspaceLabel: 'Workspace',
  pendingCount: (count: number) => `${en$(count)} ${plural(count, 'item', 'items')} to review`,
  hasError: 'Something cannot be read',
  workspaceParts: { crud: 'CRUD', design: 'Design', project: 'Project' } satisfies Record<WorkspacePart, string>,
  codeLanguageLabel: 'Language of the code',
  languageAuto: 'Detect',
  languageNames: { python: 'Python', typescript: 'TypeScript', java: 'Java', csharp: 'C#', php: 'PHP' } satisfies Record<
    LanguageId,
    string
  >,
  openFile: 'Open',
  clear: 'Clear',
  crudInputLabel: 'CRUD to read',
  crudPlaceholder: 'Paste your services or repositories here (Python, TypeScript, Java, C# or PHP), or drop the file…',
  dropFile: 'Drop the file to open it',
  fileTooLarge: (name: string) => `“${name}” is larger than 5 MB.`,
  fileError: (name: string) => `“${name}” could not be read.`,
  crudWaiting: 'Paste or open your services or repositories to start.',
  readSummary: (language: string, services: number, repositories: number, types: number) =>
    `${language} · ${en$(services)} ${plural(services, 'service', 'services')}, ${en$(repositories)} ${plural(repositories, 'repository', 'repositories')}, ${en$(types)} other ${plural(types, 'type', 'types')}`,
  noComponents: 'No service or repository found: their names end in Service or Repository, or they extend a repository of their framework.',
  position: (line: number, column: number) => `Line ${en$(line)}, column ${en$(column)}`,
  readErrors: {
    empty: 'There is nothing to read.',
    noTypes: 'No class, interface or type is declared.',
    unterminatedString: 'A string is not closed.',
    unterminatedComment: 'A comment is not closed.',
    unknownLanguage: 'The language of the code is not recognized: choose it.',
  } satisfies Record<ReadErrorCode | 'unknownLanguage', string>,
  designEmpty: 'The proposed controllers will appear here when the CRUD can be read.',
  projectEmpty: 'The generated controllers will appear here.',
}

/** The shape every language must follow. */
export type Messages = typeof en

const es: Messages = {
  languageLabel: 'Idioma',
  processedLocally: 'Procesado en local',
  tagline: 'Genera los controladores de un programa a partir del CRUD que ya tiene',
  introDescription:
    'Pega o abre tus servicios o repositorios, escritos a mano o con DB2CRUD. CRUD2Controller reconoce cada operación, explica lo que ha encontrado y te deja cambiarlo; después escribe un controlador por servicio con sus pruebas. Las rutas y el HTTP quedan para Controller2API.',
  privacyTitle: 'Tu código se queda contigo',
  privacyPoints: [
    'Tu código se lee en este navegador y no se envía a ningún sitio.',
    'Se analiza, nunca se ejecuta.',
    'Si la lectura no es segura, no se aplica nada: decides tú.',
  ],
  examplesLabel: 'Prueba un ejemplo',
  examples: { shop: 'Tienda online (Java)', library: 'Biblioteca (Python)' },
  exampleDescriptions: {
    shop: 'Un repositorio de Spring Data y un servicio con DTOs y una operación propia',
    library: 'Protocolos y servicios en parte sin tipos: algunas operaciones esperan revisión',
  },
  confirmReplace: 'El código del panel CRUD se sustituirá por el ejemplo. ¿Continuar?',
  linksLabel: 'Enlaces',
  sourceCode: 'Código fuente',
  allTools: 'Todas las herramientas',
  license: 'Licencia MIT',
  workspaceLabel: 'Área de trabajo',
  pendingCount: (count: number) => `${es$(count)} ${plural(count, 'elemento', 'elementos')} para revisar`,
  hasError: 'Hay algo que no se puede leer',
  workspaceParts: { crud: 'CRUD', design: 'Diseño', project: 'Proyecto' },
  codeLanguageLabel: 'Lenguaje del código',
  languageAuto: 'Detectar',
  languageNames: { python: 'Python', typescript: 'TypeScript', java: 'Java', csharp: 'C#', php: 'PHP' },
  openFile: 'Abrir',
  clear: 'Limpiar',
  crudInputLabel: 'CRUD que leer',
  crudPlaceholder: 'Pega aquí tus servicios o repositorios (Python, TypeScript, Java, C# o PHP), o suelta el archivo…',
  dropFile: 'Suelta el archivo para abrirlo',
  fileTooLarge: (name: string) => `“${name}” supera los 5 MB.`,
  fileError: (name: string) => `“${name}” no se ha podido leer.`,
  crudWaiting: 'Pega o abre tus servicios o repositorios para empezar.',
  readSummary: (language: string, services: number, repositories: number, types: number) =>
    `${language} · ${es$(services)} ${plural(services, 'servicio', 'servicios')}, ${es$(repositories)} ${plural(repositories, 'repositorio', 'repositorios')}, ${es$(types)} ${plural(types, 'tipo más', 'tipos más')}`,
  noComponents: 'No hay servicios ni repositorios: su nombre termina en Service o Repository, o extienden un repositorio de su framework.',
  position: (line: number, column: number) => `Línea ${es$(line)}, columna ${es$(column)}`,
  readErrors: {
    empty: 'No hay nada que leer.',
    noTypes: 'No se declara ninguna clase, interfaz ni tipo.',
    unterminatedString: 'Una cadena no está cerrada.',
    unterminatedComment: 'Un comentario no está cerrado.',
    unknownLanguage: 'No se reconoce el lenguaje del código: elígelo.',
  },
  designEmpty: 'Los controladores propuestos aparecerán aquí cuando el CRUD se pueda leer.',
  projectEmpty: 'Los controladores generados aparecerán aquí.',
}

/** Texts of every language, by language. */
export const messages: Record<Language, Messages> = { en, es }
