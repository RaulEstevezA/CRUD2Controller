/** What the API takes to create a task. */
export interface CreateTaskRequest {
  title: string
  dueAt?: Date
}

/** What the API shows of a task. */
export interface TaskResponse {
  id: number
  title: string
  done: boolean
  url: string
}
