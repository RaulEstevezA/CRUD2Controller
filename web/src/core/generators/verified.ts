/**
 * The combinations of language and settings that have passed the verification in Docker (verification/):
 * the generated controllers built with the real tools of their language and their tests passed, over
 * projects DB2CRUD generated and over hand-written ones. A combination is added here only after it passes;
 * the interface says "Not verified" for any other.
 */
import type { LanguageId } from '../surface/types.ts'
import type { GenerationSettings } from './settings.ts'

/** `language:container:response`, as verified (verification/scenarios/index.mjs, 2026-11-27). */
export const VERIFIED: ReadonlySet<string> = new Set([
  'java:none:dto',
  'java:none:entity',
  'java:spring:dto',
  'java:spring:entity',
  'java:cdi:dto',
  'java:cdi:entity',
  'python:none:dto',
  'python:none:entity',
  'typescript:none:dto',
  'typescript:none:entity',
  'typescript:nestjs:dto',
  'typescript:nestjs:entity',
  'csharp:none:dto',
  'csharp:none:entity',
  'csharp:aspnet:dto',
  'csharp:aspnet:entity',
  'php:none:dto',
  'php:none:entity',
  'php:laravel:dto',
  'php:laravel:entity',
  'php:symfony:dto',
  'php:symfony:entity',
])

/** Whether the controllers of a language, with these settings, have been verified. */
export function isVerified(language: LanguageId, settings: GenerationSettings): boolean {
  return VERIFIED.has(`${language}:${settings.container}:${settings.response}`)
}
