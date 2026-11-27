/**
 * Parts of the workspace, in the order of the flow: the CRUD that is read, the controller design, then the
 * generated project.
 */

/** The three parts, in order; below 1100px each one is a tab. */
export const WORKSPACE_PARTS = ['crud', 'design', 'project'] as const

export type WorkspacePart = (typeof WORKSPACE_PARTS)[number]
