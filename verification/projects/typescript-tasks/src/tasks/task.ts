/** A task of a to-do list. */
export class Task {
  id!: number
  title!: string
  done = false
  dueAt?: Date
}
