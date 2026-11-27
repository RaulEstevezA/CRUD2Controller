import type { Task } from './task.js'

/** Where the tasks are kept. */
export interface TaskRepository {
  findById(id: number): Promise<Task | null>
  findByTitle(title: string): Promise<Task | undefined>
  listByListId(listId: number, limit?: number): Promise<Task[]>
  save(task: Task): Promise<Task>
  remove(id: number): Promise<void>
}
