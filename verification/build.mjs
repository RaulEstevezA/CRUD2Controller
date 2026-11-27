/**
 * What a project needs to build the controllers and run their tests, added as the generated CONTROLLERS.md tells the user
 * to: the container the settings register them in and the test libraries, in the language's own build file.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Mockito for the Java tests, next to the JUnit the project already has. */
const MOCKITO = `    <dependency>
      <groupId>org.mockito</groupId>
      <artifactId>mockito-core</artifactId>
      <version>5.20.0</version>
      <scope>test</scope>
    </dependency>
`

const JUNIT = `    <dependency>
      <groupId>org.junit.jupiter</groupId>
      <artifactId>junit-jupiter</artifactId>
      <version>5.13.4</version>
      <scope>test</scope>
    </dependency>
`

/** The annotations of each container, for the controllers registered in one. */
const CONTAINERS = {
  spring: [['org.springframework', 'spring-context', '6.2.11']],
  cdi: [
    ['jakarta.enterprise', 'jakarta.enterprise.cdi-api', '4.1.0'],
    ['jakarta.inject', 'jakarta.inject-api', '2.0.1'],
  ],
}

const dependency = ([group, artifact, version]) =>
  `    <dependency>\n      <groupId>${group}</groupId>\n      <artifactId>${artifact}</artifactId>\n      <version>${version}</version>\n    </dependency>\n`

/** Packages each container needs, for the TypeScript projects. */
const NODE_CONTAINERS = { nestjs: { '@nestjs/common': '^11.1.6', 'reflect-metadata': '^0.2.2', rxjs: '^7.8.2' } }

/** Adds a package to a .csproj, unless it already has it. */
function addPackage(path, name, version) {
  let project = readFileSync(path, 'utf8')
  if (project.includes(`Include="${name}"`)) return
  project = project.replace('</Project>', `  <ItemGroup>\n    <PackageReference Include="${name}" Version="${version}" />\n  </ItemGroup>\n</Project>`)
  writeFileSync(path, project)
}

/** Every file of a folder whose name matches, at any depth. */
function find(folder, pattern) {
  const found = []
  const walk = (current) => {
    for (const name of readdirSync(current)) {
      const path = join(current, name)
      if (statSync(path).isDirectory()) walk(path)
      else if (pattern.test(name)) found.push(path)
    }
  }
  walk(folder)
  return found
}

/** Packages each PHP container needs. */
const COMPOSER_CONTAINERS = { laravel: { 'illuminate/support': '^12.0' }, symfony: { 'symfony/dependency-injection': '^7.3' } }

export function addTestDependencies(language, folder, settings) {
  if (language === 'php') {
    const path = join(folder, 'composer.json')
    const project = JSON.parse(readFileSync(path, 'utf8'))
    project.require = { ...project.require, ...(COMPOSER_CONTAINERS[settings.container] ?? {}) }
    project['require-dev'] = { 'phpunit/phpunit': '^12.4', ...project['require-dev'] }
    writeFileSync(path, `${JSON.stringify(project, null, 4)}\n`)
  }
  if (language === 'csharp') {
    for (const tests of find(folder, /\.Tests\.csproj$/)) addPackage(tests, 'NSubstitute', '5.3.0')
    if (settings.container === 'aspnet')
      for (const project of find(folder, /\.csproj$/).filter((path) => !path.endsWith('.Tests.csproj')))
        addPackage(project, 'Microsoft.Extensions.DependencyInjection.Abstractions', '10.0.0')
  }
  if (language === 'typescript') {
    const path = join(folder, 'package.json')
    const project = JSON.parse(readFileSync(path, 'utf8'))
    project.dependencies = { ...project.dependencies, ...(NODE_CONTAINERS[settings.container] ?? {}) }
    project.devDependencies = { vitest: '^3.2.4', ...project.devDependencies }
    writeFileSync(path, `${JSON.stringify(project, null, 2)}\n`)
  }
  if (language === 'java') {
    const path = join(folder, 'pom.xml')
    let pom = readFileSync(path, 'utf8')
    const missing = (artifact) => !pom.includes(`<artifactId>${artifact}</artifactId>`)
    const container = (CONTAINERS[settings.container] ?? []).filter(([, artifact]) => missing(artifact)).map(dependency).join('')
    const added = `${container}${missing('junit-jupiter') ? JUNIT : ''}${missing('mockito-core') ? MOCKITO : ''}`
    pom = pom.replace('  </dependencies>', `${added}  </dependencies>`)
    writeFileSync(path, pom)
  }
}
