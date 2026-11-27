# Verification

A combination of language and settings is shown as verified only after the controllers generated with it have been built with the real tools of their language and their tests have passed, in Docker. The combinations are recorded in `web/src/core/generators/verified.ts`; the scripts are in `verification/` (its README says how to run them).

## Scenarios

Each scenario is a CRUD and the settings to generate its controllers with (`verification/scenarios/index.mjs`):

- **Projects written by DB2CRUD**, read from its shared outputs: services over a unit of work, repositories only, DTOs, cursors, several ORMs and databases. They cover the CRUDs most people will bring from the previous tool of the suite.
- **Hand-written projects** (`verification/projects/`), for what DB2CRUD does not write: a repository of a framework (Spring Data), Python protocols, TypeScript interfaces without semicolons, a C# service interface, a PHP class with getters and setters, and outside objects the controllers take and return.

| Language | Scenarios | Tools |
|---|---|---|
| Java | 11 | Maven, Java 21, JUnit 5, Mockito |
| Python | 8 | Python 3.12, pytest |
| TypeScript | 10 | Node 24, `tsc --noEmit`, Vitest |
| C# | 7 | .NET 10 SDK, xUnit v3, NSubstitute |
| PHP | 9 | PHP 8.5, Composer, `php -l`, PHPUnit 12 |

Only the controllers' tests run: the CRUD's own may need a database, and they are DB2CRUD's to verify. Every container and both response settings of each language have at least one scenario.

## Last run

2026-11-27: the 46 scenarios pass.
