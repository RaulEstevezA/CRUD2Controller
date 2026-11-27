/**
 * Writes the project of every verification scenario to verification/.work/<scenario>/: the CRUD, the
 * controllers generated over it with the same core the web version runs, and the test dependencies they
 * need. Requires Node 22.6 or later (TypeScript files are loaded with type stripping).
 *
 * Usage: node --experimental-strip-types verification/generate.mjs [scenario-id-prefix]
 * DB2CRUD's outputs are read from ../DB2CRUD, or from DB2CRUD_DIR.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addTestDependencies } from './build.mjs'
import { SCENARIOS } from './scenarios/index.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const core = join(here, '..', 'web', 'src', 'core')
const db2crud = process.env.DB2CRUD_DIR ?? join(here, '..', '..', 'DB2CRUD')
const { readSurface } = await import(join(core, 'importers', 'code', 'registry.ts'))
const { LANGUAGES } = await import(join(core, 'importers', 'code', 'registry.ts'))
const { analyzeSurface } = await import(join(core, 'analysis', 'analyze.ts'))
const { buildDesign, NO_EDITS } = await import(join(core, 'design', 'design.ts'))
const { matchObjects } = await import(join(core, 'objects', 'match.ts'))
const { generateProject } = await import(join(core, 'generators', 'registry.ts'))

/** Source files of each language, by extension. */
const SOURCES = { java: /\.java$/, python: /\.py$/, typescript: /\.ts$/, csharp: /\.cs$/, php: /\.php$/ }

/** Every file under a folder, by its path relative to it. */
function filesOf(folder) {
  const result = {}
  const walk = (current) => {
    for (const name of readdirSync(current)) {
      const path = join(current, name)
      if (statSync(path).isDirectory()) walk(path)
      else result[relative(folder, path)] = readFileSync(path, 'utf8')
    }
  }
  walk(folder)
  return result
}

/** The files of a scenario's CRUD, and its outside objects when it has them. */
function crudOf(scenario) {
  if (scenario.db2crud) {
    const path = join(db2crud, 'shared', 'test-cases', 'outputs', `${scenario.db2crud}.json`)
    if (!existsSync(path)) throw new Error(`${scenario.id}: DB2CRUD's output ${path} is not there (set DB2CRUD_DIR)`)
    return { files: JSON.parse(readFileSync(path, 'utf8')).files, objects: {}, mapper: {} }
  }
  const folder = join(here, 'projects', scenario.project)
  const objects = existsSync(join(folder, 'objects')) ? filesOf(join(folder, 'objects')) : {}
  // The code Mapper would write, only for the scenarios that use it
  const mapper = scenario.mapper && existsSync(join(folder, 'mapper')) ? filesOf(join(folder, 'mapper')) : {}
  const files = Object.fromEntries(Object.entries(filesOf(folder)).filter(([path]) => !path.startsWith('objects') && !path.startsWith('mapper')))
  return { files, objects, mapper }
}

const prefix = process.argv[2] ?? ''
const work = join(here, '.work')
let failed = false
for (const scenario of SCENARIOS.filter((item) => item.id.startsWith(prefix))) {
  const { files, objects, mapper } = crudOf(scenario)
  // The CRUD's sources, without its tests: those are not part of what the controllers call
  const sources = Object.entries(files)
    .filter(([path]) => SOURCES[scenario.language].test(path) && !/(^|\/)(src\/test|tests?)\//.test(path))
    .map(([name, text]) => ({ name, text }))
  const read = readSurface(sources, scenario.language)
  if (!read.ok) {
    console.error(`${scenario.id}: the CRUD cannot be read`, read.error, read.source ?? '')
    failed = true
    continue
  }
  const analysis = analyzeSurface(read.surface)
  let objectsRead = null
  // Only files that declare something are objects; `__init__.py` files just make their package
  const objectsText = Object.entries(objects).filter(([name]) => !name.endsWith('__init__.py')).map(([, text]) => text).join('\n')
  if (objectsText !== '') {
    const result = LANGUAGES.find((language) => language.id === scenario.language).reader.read(objectsText)
    if (!result.ok) throw new Error(`${scenario.id}: the objects cannot be read`)
    // The first object file names the module they are imported from
    objectsRead = { matches: matchObjects(result.file.types, analysis), file: { ...result.file, name: Object.keys(objects).find((name) => !name.endsWith('__init__.py')) } }
  }
  let mapperRead = null
  const [mapperName, mapperText] = Object.entries(mapper)[0] ?? []
  if (mapperText) {
    const result = LANGUAGES.find((language) => language.id === scenario.language).reader.read(mapperText)
    if (!result.ok) throw new Error(`${scenario.id}: Mapper's code cannot be read`)
    mapperRead = { ...result.file, name: mapperName }
  }
  const project = generateProject({
    surface: read.surface,
    design: buildDesign(analysis, NO_EDITS),
    objects: objectsRead,
    mapper: mapperRead,
    settings: scenario.settings,
  })
  const folder = join(work, scenario.id)
  rmSync(folder, { recursive: true, force: true })
  const write = (path, content) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), content)
  }
  for (const [path, content] of Object.entries(files)) write(path, content)
  // The objects live in the user's project: they go next to the CRUD, in the folder of their package
  for (const [name, content] of Object.entries({ ...objects, ...mapper })) write(objectPath(scenario.language, name, content), content)
  for (const file of project.files) write(file.path, file.content)
  addTestDependencies(scenario.language, folder, scenario.settings)
  console.log(`${scenario.id}: ${project.files.length} files, ${project.plan.controllers.length} controllers`)
}
if (failed) process.exit(1)

/** Where an object file goes in the project, by the package it declares. */
function objectPath(language, name, content) {
  if (language === 'java') {
    const packageName = /^package\s+([\w.]+);/m.exec(content)?.[1] ?? ''
    return join('src', 'main', 'java', ...packageName.split('.'), name)
  }
  // The other languages keep the objects at the path they have under objects/
  return name
}
