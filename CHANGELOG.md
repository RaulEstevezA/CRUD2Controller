# Changelog

Notable changes to CRUD2Controller, the web and the desktop version together. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). Desktop releases are tagged `v<version>` and published on [Releases](https://github.com/RaulEstevezA/CRUD2Controller/releases).

## [Unreleased]

### Added

- Web and desktop: the `controller-contract.json` says more for Controller2API: the domain errors each operation raises or lets pass (from DB2CRUD's contract and from the errors a signature declares), how an update takes its changes, the field each lookup goes by, and the kind of each field and parameter and whether it may be missing. Its documentation now matches what is written, and it is no longer a draft.
- Web: the fade of the website: the page fades in and out when you come from or go to the website or another tool, with the header and the footer kept still; changing the language fades the same way; and the folded lists (the review, the inherited operations, the folders of the files) open and close smoothly. With reduced motion everything is instant.

### Fixed

- The contract marks every part of a composite key as a key (`orderId` and `line`, not only the first).
- The contract gives a `Patch<T>` field of DB2CRUD the kind of what it holds, and says it may be left out.
- PHP: the fields of an Eloquent model are the columns its docblock declares (`@property`), not its settings (`$table`, `$casts`).

## [0.2.0] - 2026-11-28

### Added

- Web: opens with the CRUD that DB2CRUD hands over (its code and its `crud-contract.json`), read once from the browser's session and shown as received from DB2CRUD. DB2CRUD's "Continue in CRUD2Controller" button will use it once it is enabled.
- Web: the links offer the desktop app for the visitor's system and architecture ("Download for macOS"), with the other architecture, the other platforms and how to open an unsigned app the first time.
- Web and desktop: the Contract section reads the entity, the key and the fields of `by` that DB2CRUD's `crud-contract.json` gives since 2026-11-28. The resource and the key of a service it describes become sure (with the contract as the reason) and a composite key is taken from it, instead of being matched by names; a contract written before still works as it did.

## [0.1.0] - 2026-11-28

First version: the web version, published at [raulesteveza.github.io/tools/CRUD2Controller](https://raulesteveza.github.io/tools/CRUD2Controller/), and the desktop version for macOS, Windows and Linux.

### Added

- Web: reads the services and repositories you paste, open or drop, in Python, TypeScript, Java, C# or PHP, detecting the language. It recognizes the repositories of Spring Data, Panache, TypeORM, MikroORM, Django, Ardalis and Doctrine with the operations they inherit, finds the entity of each component and its key, and says what each operation does (create, get, list, update, delete, find by a field, list by a parent, link, unlink, or an operation of its own) with its confidence and why. Two examples: an online shop in Java and a library in Python.
- Web: the design pane can be corrected before anything is generated: leave an operation out of the controller, change what it does, or confirm what waits for review, with undo, redo (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z) and reset. Inherited operations of a framework are folded apart, with the usual ones (save, find by id, find all, delete by id) in the controller by default.
- Web: an Objects section takes the outside objects the controllers should take and return (`ProductRequest`, `ProductResponse`). They are related to the service of their resource, and their fields to the resource's, by name; a field with no match is left for review.
- Web: writes the controllers in the language of the CRUD: Python, TypeScript, Java, C# or PHP. One per service, or per repository when no service manages its resource; each method passes the call on, turns a missing row into a `notFound` error, and takes the outside objects or returns a response DTO in place of the entity. What waits for review or has no value is left as a `TODO`. Each controller gets its tests over a simulated CRUD (JUnit and Mockito, pytest, Vitest, xUnit and NSubstitute, PHPUnit), and every project a `controller-contract.json` for Controller2API and a `CONTROLLERS.md` with what it needs.
- Web: the project pane shows the generated files with their settings (the dependency container of Spring, Jakarta CDI, NestJS, ASP.NET Core, Laravel or Symfony; response DTOs or the entities as they are), says whether those settings are verified, and copies or downloads them as a .zip.
- Web: a Mapper section takes the conversions Mapper wrote for the project (functions, static methods, MapStruct mappers); the controllers call them instead of copying fields, so nothing is left as a `TODO` there.
- Web: a Contract section takes the `crud-contract.json` of DB2CRUD with its code: the operations it lists are taken as sure.
- Verification in Docker (`verification/`): the controllers generated over 50 projects, written by DB2CRUD or by hand, build with the real tools of their language and pass their tests.
- Web: the screen of the tool, with the header and footer of the website, the presentation, and the CRUD, design and project panes, which become tabs below 1100px. English and Spanish, following the language chosen on the website.
- Desktop: the same tool in Python and PySide6, with the CRUD, design and project panes, undo and redo, the examples, English and Spanish, and the settings remembered on this computer. It passes the same shared cases as the web version, so it writes the same controllers, tests, `controller-contract.json` and `CONTROLLERS.md`. It also opens several files of the CRUD at once and reads them together, and saves one file or the whole project as a .zip where you choose. Built for macOS, Windows and Linux by GitHub Actions.

[Unreleased]: https://github.com/RaulEstevezA/CRUD2Controller/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/RaulEstevezA/CRUD2Controller/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/RaulEstevezA/CRUD2Controller/releases/tag/v0.1.0
