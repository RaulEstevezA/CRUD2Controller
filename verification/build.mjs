/**
 * What a project needs to build the controllers and run their tests, added as the generated CONTROLLERS.md tells the user
 * to: the container the settings register them in and the test libraries, in the language's own build file.
 */
import { readFileSync, writeFileSync } from 'node:fs'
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

export function addTestDependencies(language, folder, settings) {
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
