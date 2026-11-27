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
