/**
 * Tests of the TypeScript generator. That the code type-checks and its tests pass is checked in Docker
 * (verification/); these check what each file says.
 */
import { describe, expect, it } from 'vitest'
import { analyzeSurface } from '../../analysis/analyze.ts'
import { buildDesign, NO_EDITS } from '../../design/design.ts'
import type { GeneratedFile } from '../../export/files.ts'
import { readSurface } from '../../importers/code/registry.ts'
import { generateProject } from '../registry.ts'
import { DEFAULT_SETTINGS, type GenerationSettings } from '../settings.ts'
import { relativePath } from './modules.ts'

const ENTITY = `export class Task {
  id!: number
  title!: string
  dueAt?: Date
}
`

const REPOSITORY = `import type { Task } from '../entities/task.js'

export interface TaskRepository {
  findById(id: number): Promise<Task | null>
  list(offset = 0, limit?: number): Promise<Task[]>
  save(task: Task): Promise<Task>
}
`

function generate(settings: GenerationSettings = DEFAULT_SETTINGS): GeneratedFile[] {
  const read = readSurface(
    [
      { name: 'src/entities/task.ts', text: ENTITY },
      { name: 'src/repositories/task.ts', text: REPOSITORY },
    ],
    'typescript',
  )
  if (!read.ok) throw new Error('not read')
  const design = buildDesign(analyzeSurface(read.surface), NO_EDITS)
  return generateProject({ surface: read.surface, design, objects: null, settings })!.files
}

const file = (files: GeneratedFile[], path: string) => files.find((item) => item.path === path)!.content

describe('typescriptGenerator', () => {
  it('writes relative imports with the extension the CRUD uses', () => {
    expect(relativePath('src/controllers/task.ts', 'src/repositories/task.ts', '.js')).toBe('../repositories/task.js')
    expect(relativePath('src/controllers/task.ts', 'src/controllers/errors.ts', '')).toBe('./errors')
    expect(relativePath('test/controllers/task.test.ts', 'src/controllers/task.ts', '.js')).toBe('../../src/controllers/task.js')
  })

  it('writes a controller over the repository, awaiting it and keeping its parameters', () => {
    const files = generate()
    expect(files.map((item) => item.path)).toEqual([
      'src/controllers/task.ts',
      'src/controllers/responses.ts',
      'src/controllers/errors.ts',
      'test/controllers/task.test.ts',
      'controller-contract.json',
      'CONTROLLERS.md',
    ])
    const controller = file(files, 'src/controllers/task.ts')
    expect(controller).toContain("import type { TaskRepository } from '../repositories/task.js'")
    expect(controller).toContain("import { NotFoundError } from './errors.js'")
    expect(controller).toContain('  constructor(private readonly taskRepository: TaskRepository) {}')
    expect(controller).toContain(
      [
        '  async get(id: number): Promise<TaskResponse> {',
        '    const found = await this.taskRepository.findById(id)',
        "    if (found === null || found === undefined) throw new NotFoundError('Task', id)",
        '    return toTaskResponse(found)',
      ].join('\n'),
    )
    expect(controller).toContain('  async list(offset = 0, limit?: number): Promise<TaskResponse[]> {')
    expect(file(files, 'src/controllers/responses.ts')).toContain(
      'export interface TaskResponse {\n  id: number\n  title: string\n  dueAt?: Date\n}',
    )
  })

  it('registers the controllers in Nest when the settings say so', () => {
    const controller = file(generate({ ...DEFAULT_SETTINGS, container: 'nestjs' }), 'src/controllers/task.ts')
    expect(controller).toContain("import { Injectable } from '@nestjs/common'")
    expect(controller).toContain('@Injectable()\nexport class TaskController {')
    // An interface cannot be injected by its type
    expect(controller).toContain('// TODO: Nest cannot inject the interface TaskRepository by its type')
  })

  it('tests each method over an object of vi.fn()', () => {
    const test = file(generate(), 'test/controllers/task.test.ts')
    expect(test).toContain("import { TaskController } from '../../src/controllers/task.js'")
    expect(test).toContain('  const crud = { findById: vi.fn(), list: vi.fn(), save: vi.fn() }')
    expect(test).toContain('    crud.findById.mockResolvedValue(null)\n    await expect(controller.get(id)).rejects.toThrow(NotFoundError)')
  })
})
