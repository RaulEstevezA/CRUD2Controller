/**
 * The verification scenarios: a CRUD, the settings to generate its controllers with, and the language that
 * builds it. A CRUD comes from a project DB2CRUD generated (its shared outputs, read from the sibling
 * repository) or from a hand-written project in verification/projects/.
 *
 * Only the controllers' tests run: the CRUD's own may need a database, and they are DB2CRUD's to verify.
 */

/** Settings of a scenario: the defaults, changed where a scenario says. */
const DEFAULTS = { container: 'none', response: 'dto' }

/** @type {{ id: string; language: string; db2crud?: string; project?: string; mapper?: boolean; settings?: object }[]} */
export const SCENARIOS = [
  // Java: JPA with services, with repositories only, with DTOs; plain JDBC; Spring Data MongoDB; Spring Data JPA by hand
  { id: 'java-jpa-services', language: 'java', db2crud: 'jpa-sqlite-defaults' },
  { id: 'java-jpa-repositories-only', language: 'java', db2crud: 'jpa-sqlite-repositories-only' },
  { id: 'java-jpa-record-dtos', language: 'java', db2crud: 'jpa-postgresql-record-dtos-patch', settings: { container: 'cdi' } },
  { id: 'java-jpa-class-dtos', language: 'java', db2crud: 'jpa-mariadb-caller-class-dtos-full', settings: { response: 'entity' } },
  { id: 'java-sql-services', language: 'java', db2crud: 'java-sql-sqlite-defaults' },
  { id: 'java-sql-cursor', language: 'java', db2crud: 'java-sql-postgresql-record-dtos-patch-cursor' },
  { id: 'java-springdata-mongodb', language: 'java', db2crud: 'springdata-mongodb-defaults', settings: { container: 'spring' } },
  { id: 'java-springdata-mongodb-repositories-only', language: 'java', db2crud: 'springdata-mongodb-repositories-only' },
  { id: 'java-spring-orders', language: 'java', project: 'java-spring-orders', settings: { container: 'spring' } },
  { id: 'java-springdata-mongodb-entities', language: 'java', db2crud: 'springdata-mongodb-defaults', settings: { container: 'spring', response: 'entity' } },
  { id: 'java-sql-cursor-cdi-entities', language: 'java', db2crud: 'java-sql-postgresql-record-dtos-patch-cursor', settings: { container: 'cdi', response: 'entity' } },
  // Python: SQLAlchemy sync and async, repositories only, Django, plain SQL, Beanie
  { id: 'python-sqlalchemy-services', language: 'python', db2crud: 'sqlalchemy-sqlite-defaults' },
  { id: 'python-sqlalchemy-async', language: 'python', db2crud: 'sqlalchemy-sqlite-conversions-async' },
  { id: 'python-sqlalchemy-repositories-only', language: 'python', db2crud: 'sqlalchemy-sqlite-repositories-only' },
  { id: 'python-sqlalchemy-dataclass-cursor', language: 'python', db2crud: 'sqlalchemy-mariadb-async-dataclass-cursor', settings: { response: 'entity' } },
  { id: 'python-django', language: 'python', db2crud: 'django-sqlite-defaults' },
  { id: 'python-sql-dtos', language: 'python', db2crud: 'python-sql-postgresql-dtos-cursor' },
  { id: 'python-beanie-repositories-only', language: 'python', db2crud: 'beanie-mongodb-repositories-only' },
  { id: 'python-library', language: 'python', project: 'python-library' },
  // TypeScript: TypeORM, Prisma, Drizzle, Sequelize, Mongoose, plain SQL; services, repositories only, DTOs
  { id: 'typescript-typeorm-services', language: 'typescript', db2crud: 'typeorm-sqlite-defaults' },
  { id: 'typescript-typeorm-repositories-only', language: 'typescript', db2crud: 'typeorm-sqlite-repositories-only' },
  { id: 'typescript-typeorm-class-dtos', language: 'typescript', db2crud: 'typeorm-postgresql-class-dtos', settings: { container: 'nestjs' } },
  { id: 'typescript-prisma-services', language: 'typescript', db2crud: 'prisma-sqlite-defaults' },
  { id: 'typescript-drizzle-services', language: 'typescript', db2crud: 'drizzle-sqlite-defaults' },
  { id: 'typescript-sequelize-repositories-only', language: 'typescript', db2crud: 'sequelize-sqlite-repositories-only' },
  { id: 'typescript-mongoose-cursor', language: 'typescript', db2crud: 'mongoose-mongodb-dtos-cursor-by-table', settings: { response: 'entity' } },
  { id: 'typescript-sql-services', language: 'typescript', db2crud: 'typescript-sql-sqlite-defaults' },
  { id: 'typescript-tasks', language: 'typescript', project: 'typescript-tasks', settings: { container: 'nestjs' } },
  { id: 'typescript-typeorm-nestjs-entities', language: 'typescript', db2crud: 'typeorm-sqlite-repositories-only', settings: { container: 'nestjs', response: 'entity' } },
  // C#: EF Core with services and with repositories only, record DTOs, plain SQL, the MongoDB driver
  { id: 'csharp-efcore-services', language: 'csharp', db2crud: 'efcore-sqlite-defaults' },
  { id: 'csharp-efcore-repositories-only', language: 'csharp', db2crud: 'efcore-sqlite-repositories-only', settings: { container: 'aspnet' } },
  { id: 'csharp-efcore-record-dtos', language: 'csharp', db2crud: 'efcore-postgresql-record-dtos-patch' },
  { id: 'csharp-sql-services', language: 'csharp', db2crud: 'csharp-sql-sqlite-defaults', settings: { response: 'entity' } },
  { id: 'csharp-mongodriver-repositories-only', language: 'csharp', db2crud: 'mongodriver-mongodb-repositories-only' },
  { id: 'csharp-orders', language: 'csharp', project: 'csharp-orders', settings: { container: 'aspnet' } },
  { id: 'csharp-efcore-aspnet-entities', language: 'csharp', db2crud: 'efcore-sqlite-repositories-only', settings: { container: 'aspnet', response: 'entity' } },
  // PHP: Doctrine with services and with repositories only, Eloquent, plain SQL, the MongoDB library
  { id: 'php-doctrine-services', language: 'php', db2crud: 'doctrine-sqlite-defaults' },
  { id: 'php-doctrine-repositories-only', language: 'php', db2crud: 'doctrine-sqlite-repositories-only', settings: { container: 'symfony' } },
  { id: 'php-doctrine-readonly-dtos', language: 'php', db2crud: 'doctrine-postgresql-readonly-dtos-patch' },
  { id: 'php-eloquent-repositories-only', language: 'php', db2crud: 'eloquent-sqlite-repositories-only', settings: { container: 'laravel' } },
  { id: 'php-sql-services', language: 'php', db2crud: 'php-sql-sqlite-defaults', settings: { response: 'entity' } },
  { id: 'php-mongodb-repositories-only', language: 'php', db2crud: 'mongophp-mongodb-repositories-only' },
  { id: 'php-library', language: 'php', project: 'php-library', settings: { container: 'laravel' } },
  { id: 'php-doctrine-symfony-entities', language: 'php', db2crud: 'doctrine-sqlite-repositories-only', settings: { container: 'symfony', response: 'entity' } },
  { id: 'php-eloquent-laravel-entities', language: 'php', db2crud: 'eloquent-sqlite-repositories-only', settings: { container: 'laravel', response: 'entity' } },
  // The conversions Mapper writes, called by the controllers instead of copying fields
  { id: 'java-spring-orders-mapper', language: 'java', project: 'java-spring-orders', mapper: true },
  { id: 'python-library-mapper', language: 'python', project: 'python-library', mapper: true },
  { id: 'typescript-tasks-mapper', language: 'typescript', project: 'typescript-tasks', mapper: true },
  { id: 'csharp-orders-mapper', language: 'csharp', project: 'csharp-orders', mapper: true },
  { id: 'php-library-mapper', language: 'php', project: 'php-library', mapper: true },
].map((scenario) => ({ ...scenario, settings: { ...DEFAULTS, ...scenario.settings } }))
