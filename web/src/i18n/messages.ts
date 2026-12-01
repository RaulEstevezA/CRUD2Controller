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
import type { Confidence } from '../core/analysis/confidence.ts'
import type { OperationKind, Reason } from '../core/analysis/operations.ts'
import type { KeyReason, ResourceReason } from '../core/analysis/resource.ts'
import type { ComponentRole, RoleSignal } from '../core/surface/types.ts'
import type { ContainerId, ResponseChoice } from '../core/generators/settings.ts'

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
  examplesLabel: 'Try an example',
  examples: { shop: 'Online shop (Java)', library: 'Library (Python)' } satisfies Record<ExampleId, string>,
  exampleDescriptions: {
    shop: 'A Spring Data repository and a service with DTOs and an operation of its own',
    library: 'Protocols and services partly without type hints: some operations wait for review',
  } satisfies Record<ExampleId, string>,
  confirmReplace: 'The code in the CRUD pane will be replaced by the example. Continue?',
  status: {
    exact: 'Exact',
    probable: 'Likely',
    review: 'Review',
    conflict: 'Conflict',
    none: 'No match',
    manual: 'Edited',
  } satisfies Record<Confidence | 'manual', string>,
  roles: { service: 'Service', repository: 'Repository' } satisfies Record<ComponentRole, string>,
  signal: (signal: RoleSignal): string =>
    signal.kind === 'framework'
      ? `extends ${signal.base}`
      : signal.kind === 'annotation'
        ? `marked @${signal.annotation}`
        : `its name ends in ${signal.suffix}`,
  kinds: {
    create: 'create',
    get: 'get by key',
    list: 'list',
    update: 'update',
    delete: 'delete',
    find: 'find by field',
    listByParent: 'list by parent',
    link: 'link',
    unlink: 'unlink',
    custom: 'own operation',
  } satisfies Record<OperationKind, string>,
  resourceLabel: 'Resource',
  keyLabel: 'key',
  noResource: 'No resource: only its own operations',
  noKey: 'key not found',
  resourceReason: {
    framework: 'given by the framework interface',
    returns: 'from what its operations return',
    name: 'from its name',
    contract: 'the crud-contract of DB2CRUD says so',
  } satisfies Record<ResourceReason, string>,
  keyReason: {
    annotation: 'marked as the key',
    framework: 'key type given by the framework',
    name: 'from its name',
    contract: 'the crud-contract of DB2CRUD says so',
  } satisfies Record<KeyReason, string>,
  reason: (reason: Reason): string => {
    switch (reason.code) {
      case 'framework':
        return `Inherited from ${reason.base}.`
      case 'verb':
        return `Its name starts with “${reason.verb}”.`
      case 'signature':
        return 'Its parameters and result fit.'
      case 'noTypes':
        return 'The code gives no types to check it: confirm it.'
      case 'signatureMismatch':
        return `Its result does not fit: one of ${reason.expected.join(', ')} was expected.`
      case 'field':
        return `Looks rows up by “${reason.field}”.`
      case 'missingField':
        return `The entity has no field “${reason.field}”.`
      case 'noVerb':
        return 'No verb recognized: it keeps its own controller method.'
      case 'duplicate':
        return `Also gets by key: ${reason.others.join(', ')}. Choose one.`
      case 'contract':
        return 'The crud-contract of DB2CRUD says so.'
    }
  },
  designWaiting: 'The proposed controllers will appear here when the CRUD can be read.',
  pendingSummary: (count: number) => `${en$(count)} ${plural(count, 'proposal', 'proposals')} to review`,
  operationsLabel: (name: string) => `Operations of ${name}`,
  inheritedSummary: (base: string, included: number, count: number) =>
    `Inherited from ${base}: ${en$(included)} of ${en$(count)} in the controller`,
  inheritedLabel: (base: string) => `Operations inherited from ${base}`,
  includeOperation: (name: string) => `Include “${name}” in the controller`,
  kindOf: (name: string) => `What “${name}” does`,
  confirm: 'Confirm',
  undo: 'Undo',
  redo: 'Redo',
  undoShortcut: 'Undo (Ctrl/Cmd+Z)',
  redoShortcut: 'Redo (Ctrl/Cmd+Shift+Z)',
  reset: 'Reset',
  linksLabel: 'Downloads and links',
  downloadDesktop: 'Download for desktop',
  downloadFor: (platform: string) => `Download for ${platform}`,
  otherPlatforms: 'Other platforms',
  otherArchitecture: (architecture: string) => `${architecture} version`,
  downloadNote: 'Desktop version for Windows, macOS and Linux. It is not signed, so the first time your system will show a warning.',
  howToOpen: 'How to open it',
  howToOpenUrl: 'https://github.com/RaulEstevezA/CRUD2Controller/blob/main/desktop/README_en.md#opening-it-the-first-time',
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
  directions: { in: 'goes in', out: 'comes out', both: 'both ways' },
  objectsOf: (name: string) => `Outside objects of ${name}`,
  fieldsWithoutMatch: (fields: string[]) => `no match for ${fields.join(', ')}: a TODO in the code`,
  objectsWithoutResource: (count: number) => `${en$(count)} ${plural(count, 'object relates', 'objects relate')} to no resource`,
  inputSectionsLabel: 'What to read',
  inputSections: { crud: 'CRUD', objects: 'Objects', mapper: 'Mapper', contract: 'Contract' },
  contractInputLabel: "DB2CRUD's crud-contract to read",
  contractPlaceholder:
    'Optional: when the CRUD comes from DB2CRUD, paste or open its crud-contract.json. What it says of each operation is taken as sure; the code still gives what they take and return.',
  contractWaitCrud: 'The contract is read once the CRUD can be read.',
  contractWaiting: 'Optional: without it, what each operation does is read from the code.',
  contractSummary: (count: number) => `${en$(count)} ${plural(count, 'operation', 'operations')} of the code made sure by the contract`,
  contractErrors: {
    notJson: 'It is not JSON.',
    notContract: 'It is not a crud-contract of DB2CRUD.',
    newerVersion: 'It is of a newer version than this tool reads.',
    language: 'It is of a project in another language.',
  } satisfies Record<'notJson' | 'notContract' | 'newerVersion' | 'language', string>,
  mapperInputLabel: "Mapper's conversions to read",
  mapperPlaceholder:
    'Optional: paste the conversions Mapper wrote for your project (toProduct, mapProductToProductResponse…), in the language of the CRUD. The controllers call them instead of copying fields.',
  mapperWaitCrud: "Mapper's code is read once the CRUD can be read.",
  mapperWaiting: 'Optional: without it, the controllers copy the fields with the same name and leave a TODO for the rest.',
  mapperSummary: (count: number) => `${en$(count)} ${plural(count, 'conversion', 'conversions')} found`,
  mapperNone: 'No conversion found: a function that takes one object and gives another.',
  convertedByMapper: "converted by Mapper's code",
  objectsInputLabel: 'Outside objects to read',
  objectsPlaceholder:
    'Optional: paste the objects your controllers take and return (ProductRequest, ProductResponse…), in the language of the CRUD.',
  objectsWaitCrud: 'The objects are read once the CRUD can be read.',
  objectsWaiting: 'Optional: without objects, the controllers use the types of the services.',
  objectsSummary: (count: number, related: number) =>
    `${en$(count)} ${plural(count, 'object', 'objects')}, ${en$(related)} related to a resource`,
  crudWaiting: 'Paste or open your services or repositories to start.',
  receivedFrom: (tool: string) => `CRUD received from ${tool}`,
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
  projectEmpty: 'The generated controllers will appear here.',
  settingsLabel: 'Settings of the generated controllers',
  containerLabel: 'Container',
  containers: {
    none: 'None: built by hand',
    spring: 'Spring',
    cdi: 'Jakarta CDI',
    aspnet: 'ASP.NET Core',
    nestjs: 'NestJS',
    laravel: 'Laravel',
    symfony: 'Symfony',
  } satisfies Record<ContainerId, string>,
  responseLabel: 'Entities returned',
  responses: { dto: 'As a response DTO', entity: 'As they are' } satisfies Record<ResponseChoice, string>,
  entityNotice: 'The controllers return the entities as the CRUD gives them: every field goes out, also those meant to stay inside.',
  verified: 'Verified: controllers with these settings build and pass their tests in Docker.',
  notVerified: 'Not verified yet with these settings.',
  copy: 'Copy',
  copied: 'Copied',
  downloadFile: 'Download file',
  downloadZip: (count: number) => `Download .zip (${en$(count)} ${plural(count, 'file', 'files')})`,
  // continueInController2API: 'Continue in Controller2API',
  fileTreeLabel: 'Generated files',
  fileLabel: (path: string) => `Contents of ${path}`,
  todoCount: (count: number) => `${en$(count)} TODO`,
}

/** The shape every language must follow. */
export type Messages = typeof en

const es: Messages = {
  languageLabel: 'Idioma',
  processedLocally: 'Procesado en local',
  tagline: 'Genera los controladores de un programa a partir del CRUD que ya tiene',
  introDescription:
    'Pega o abre tus servicios o repositorios, escritos a mano o con DB2CRUD. CRUD2Controller reconoce cada operación, explica lo que ha encontrado y te deja cambiarlo; después escribe un controlador por servicio con sus pruebas. Las rutas y el HTTP quedan para Controller2API.',
  examplesLabel: 'Prueba un ejemplo',
  examples: { shop: 'Tienda online (Java)', library: 'Biblioteca (Python)' },
  exampleDescriptions: {
    shop: 'Un repositorio de Spring Data y un servicio con DTOs y una operación propia',
    library: 'Protocolos y servicios en parte sin tipos: algunas operaciones esperan revisión',
  },
  confirmReplace: 'El código del panel CRUD se sustituirá por el ejemplo. ¿Continuar?',
  status: { exact: 'Exacta', probable: 'Probable', review: 'Revisar', conflict: 'Conflicto', none: 'Sin coincidencia', manual: 'Editada' },
  roles: { service: 'Servicio', repository: 'Repositorio' },
  signal: (signal: RoleSignal): string =>
    signal.kind === 'framework'
      ? `extiende ${signal.base}`
      : signal.kind === 'annotation'
        ? `marcado con @${signal.annotation}`
        : `su nombre termina en ${signal.suffix}`,
  kinds: {
    create: 'crear',
    get: 'obtener por clave',
    list: 'listar',
    update: 'actualizar',
    delete: 'borrar',
    find: 'buscar por campo',
    listByParent: 'listar por padre',
    link: 'enlazar',
    unlink: 'desenlazar',
    custom: 'operación propia',
  },
  resourceLabel: 'Recurso',
  keyLabel: 'clave',
  noResource: 'Sin recurso: solo operaciones propias',
  noKey: 'clave no encontrada',
  resourceReason: {
    framework: 'lo da la interfaz del framework',
    returns: 'por lo que devuelven sus operaciones',
    name: 'por su nombre',
    contract: 'lo dice el crud-contract de DB2CRUD',
  },
  keyReason: {
    annotation: 'marcada como clave',
    framework: 'el framework da su tipo',
    name: 'por su nombre',
    contract: 'lo dice el crud-contract de DB2CRUD',
  },
  reason: (reason: Reason): string => {
    switch (reason.code) {
      case 'framework':
        return `Heredada de ${reason.base}.`
      case 'verb':
        return `Su nombre empieza por «${reason.verb}».`
      case 'signature':
        return 'Sus parámetros y su resultado encajan.'
      case 'noTypes':
        return 'El código no da tipos para comprobarla: confírmala.'
      case 'signatureMismatch':
        return `Su resultado no encaja: se esperaba ${reason.expected.join(', ')}.`
      case 'field':
        return `Busca por «${reason.field}».`
      case 'missingField':
        return `La entidad no tiene el campo «${reason.field}».`
      case 'noVerb':
        return 'No se reconoce el verbo: tendrá su propio método en el controlador.'
      case 'duplicate':
        return `También obtiene por clave: ${reason.others.join(', ')}. Elige una.`
      case 'contract':
        return 'Lo dice el crud-contract de DB2CRUD.'
    }
  },
  designWaiting: 'Los controladores propuestos aparecerán aquí cuando el CRUD se pueda leer.',
  pendingSummary: (count: number) => `${es$(count)} ${plural(count, 'propuesta', 'propuestas')} para revisar`,
  operationsLabel: (name: string) => `Operaciones de ${name}`,
  inheritedSummary: (base: string, included: number, count: number) =>
    `Heredadas de ${base}: ${es$(included)} de ${es$(count)} en el controlador`,
  inheritedLabel: (base: string) => `Operaciones heredadas de ${base}`,
  includeOperation: (name: string) => `Incluir «${name}» en el controlador`,
  kindOf: (name: string) => `Qué hace «${name}»`,
  confirm: 'Confirmar',
  undo: 'Deshacer',
  redo: 'Rehacer',
  undoShortcut: 'Deshacer (Ctrl/Cmd+Z)',
  redoShortcut: 'Rehacer (Ctrl/Cmd+Shift+Z)',
  reset: 'Restablecer',
  linksLabel: 'Descargas y enlaces',
  downloadDesktop: 'Descargar para escritorio',
  downloadFor: (platform) => `Descargar para ${platform}`,
  otherPlatforms: 'Otras plataformas',
  otherArchitecture: (architecture) => `Versión ${architecture}`,
  downloadNote: 'Versión de escritorio para Windows, macOS y Linux. No está firmada, así que la primera vez el sistema mostrará un aviso.',
  howToOpen: 'Cómo abrirla',
  howToOpenUrl: 'https://github.com/RaulEstevezA/CRUD2Controller/blob/main/desktop/README_es.md#abrirla-la-primera-vez',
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
  directions: { in: 'entra', out: 'sale', both: 'en los dos sentidos' },
  objectsOf: (name: string) => `Objetos de fuera de ${name}`,
  fieldsWithoutMatch: (fields: string[]) => `sin pareja: ${fields.join(', ')}; un TODO en el código`,
  objectsWithoutResource: (count: number) =>
    `${es$(count)} ${plural(count, 'objeto no se relaciona', 'objetos no se relacionan')} con ningún recurso`,
  inputSectionsLabel: 'Qué leer',
  inputSections: { crud: 'CRUD', objects: 'Objetos', mapper: 'Mapper', contract: 'Contrato' },
  contractInputLabel: 'crud-contract de DB2CRUD que leer',
  contractPlaceholder:
    'Opcional: si el CRUD viene de DB2CRUD, pega o abre su crud-contract.json. Lo que dice de cada operación se toma como seguro; el código sigue dando lo que reciben y devuelven.',
  contractWaitCrud: 'El contrato se lee cuando el CRUD se puede leer.',
  contractWaiting: 'Opcional: sin él, lo que hace cada operación se lee del código.',
  contractSummary: (count: number) =>
    `${es$(count)} ${plural(count, 'operación del código asegurada', 'operaciones del código aseguradas')} por el contrato`,
  contractErrors: {
    notJson: 'No es JSON.',
    notContract: 'No es un crud-contract de DB2CRUD.',
    newerVersion: 'Es de una versión más nueva de la que esta herramienta lee.',
    language: 'Es de un proyecto en otro lenguaje.',
  },
  mapperInputLabel: 'Conversiones de Mapper que leer',
  mapperPlaceholder:
    'Opcional: pega las conversiones que Mapper escribió para tu proyecto (toProduct, mapProductToProductResponse…), en el lenguaje del CRUD. Los controladores las llaman en vez de copiar campos.',
  mapperWaitCrud: 'El código de Mapper se lee cuando el CRUD se puede leer.',
  mapperWaiting: 'Opcional: sin él, los controladores copian los campos con el mismo nombre y dejan un TODO para el resto.',
  mapperSummary: (count: number) => `${es$(count)} ${plural(count, 'conversión encontrada', 'conversiones encontradas')}`,
  mapperNone: 'No se encuentra ninguna conversión: una función que recibe un objeto y devuelve otro.',
  convertedByMapper: 'lo convierte el código de Mapper',
  objectsInputLabel: 'Objetos de fuera que leer',
  objectsPlaceholder:
    'Opcional: pega los objetos que reciben y devuelven tus controladores (ProductRequest, ProductResponse…), en el lenguaje del CRUD.',
  objectsWaitCrud: 'Los objetos se leen cuando el CRUD se puede leer.',
  objectsWaiting: 'Opcional: sin objetos, los controladores usan los tipos de los servicios.',
  objectsSummary: (count: number, related: number) =>
    `${es$(count)} ${plural(count, 'objeto', 'objetos')}, ${es$(related)} relacionados con un recurso`,
  crudWaiting: 'Pega o abre tus servicios o repositorios para empezar.',
  receivedFrom: (tool: string) => `CRUD recibido de ${tool}`,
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
  projectEmpty: 'Los controladores generados aparecerán aquí.',
  settingsLabel: 'Ajustes de los controladores generados',
  containerLabel: 'Contenedor',
  containers: {
    none: 'Ninguno: se crean a mano',
    spring: 'Spring',
    cdi: 'Jakarta CDI',
    aspnet: 'ASP.NET Core',
    nestjs: 'NestJS',
    laravel: 'Laravel',
    symfony: 'Symfony',
  },
  responseLabel: 'Entidades devueltas',
  responses: { dto: 'Como DTO de respuesta', entity: 'Tal cual' },
  entityNotice:
    'Los controladores devuelven las entidades tal como las da el CRUD: salen todos sus campos, también los que deberían quedarse dentro.',
  verified: 'Verificado: los controladores con estos ajustes compilan y pasan sus pruebas en Docker.',
  notVerified: 'Aún no verificado con estos ajustes.',
  copy: 'Copiar',
  copied: 'Copiado',
  downloadFile: 'Descargar archivo',
  downloadZip: (count: number) => `Descargar .zip (${es$(count)} ${plural(count, 'archivo', 'archivos')})`,
  // continueInController2API: 'Continuar en Controller2API',
  fileTreeLabel: 'Archivos generados',
  fileLabel: (path: string) => `Contenido de ${path}`,
  todoCount: (count: number) => `${es$(count)} TODO`,
}

/** Texts of every language, by language. */
export const messages: Record<Language, Messages> = { en, es }
