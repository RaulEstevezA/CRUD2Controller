import { Task } from '../tasks/task.js'
import type { CreateTaskRequest, TaskResponse } from './tasks.js'

export function mapCreateTaskRequestToTask(source: CreateTaskRequest): Task {
  return Object.assign(new Task(), { title: source.title, dueAt: source.dueAt })
}

export function mapTaskToTaskResponse(source: Task): TaskResponse {
  return { id: source.id, title: source.title, done: source.done, url: `/tasks/${source.id}` }
}
