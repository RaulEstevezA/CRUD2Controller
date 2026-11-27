/**
 * What the user chooses about the generated code (decisions 2 and 5): where the controllers are registered,
 * and what they return when the CRUD returns its entities.
 */

/**
 * The dependency container the controllers are registered in, or `none` when they are built by hand.
 * Dependencies always come through the constructor; the container only adds its registration.
 */
export type ContainerId = 'none' | 'spring' | 'cdi' | 'aspnet' | 'nestjs' | 'laravel' | 'symfony'

/** What a controller returns when the CRUD returns an entity: a response DTO written for it, or the entity. */
export type ResponseChoice = 'dto' | 'entity'

export interface GenerationSettings {
  container: ContainerId
  response: ResponseChoice
}

export const DEFAULT_SETTINGS: GenerationSettings = { container: 'none', response: 'dto' }

const CONTAINERS: readonly ContainerId[] = ['none', 'spring', 'cdi', 'aspnet', 'nestjs', 'laravel', 'symfony']

/** Settings read back from storage, with the defaults for anything missing or unknown. */
export function normalizeSettings(value: unknown): GenerationSettings {
  const given = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof GenerationSettings, unknown>>
  return {
    container: CONTAINERS.includes(given.container as ContainerId) ? (given.container as ContainerId) : DEFAULT_SETTINGS.container,
    response: given.response === 'entity' ? 'entity' : 'dto',
  }
}
