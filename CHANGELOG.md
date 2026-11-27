# Changelog

Notable changes to CRUD2Controller, the web and the desktop version together. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). Desktop releases will be tagged `v<version>` and published on [Releases](https://github.com/RaulEstevezA/CRUD2Controller/releases).

## [Unreleased]

### Added

- Web: reads the services and repositories you paste, open or drop, in Python, TypeScript, Java, C# or PHP, detecting the language. It recognizes the repositories of Spring Data, Panache, TypeORM, MikroORM, Django, Ardalis and Doctrine with the operations they inherit, finds the entity of each component and its key, and says what each operation does (create, get, list, update, delete, find by a field, list by a parent, link, unlink, or an operation of its own) with its confidence and why. Two examples: an online shop in Java and a library in Python.
- Web: the screen of the tool, with the header and footer of the website, the presentation with its privacy note, and the CRUD, design and project panes, which become tabs below 1100px. English and Spanish, following the language chosen on the website.

[Unreleased]: https://github.com/RaulEstevezA/CRUD2Controller/commits/main
