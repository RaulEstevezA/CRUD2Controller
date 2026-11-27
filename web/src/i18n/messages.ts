/**
 * Interface texts in English and Spanish.
 *
 * `en` defines the shape of the texts; `es` must have exactly the same keys, which the `Messages` type
 * checks. To add a text, add it to both. Texts that depend on a value are functions.
 */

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
  linksLabel: 'Links',
  sourceCode: 'Source code',
  allTools: 'All tools',
  license: 'MIT License',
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
  linksLabel: 'Enlaces',
  sourceCode: 'Código fuente',
  allTools: 'Todas las herramientas',
  license: 'Licencia MIT',
}

/** Texts of every language, by language. */
export const messages: Record<Language, Messages> = { en, es }
