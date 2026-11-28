# Interoperability

What CRUD2Controller reads from the other apps of the suite and what it leaves for them. Everything is a file, or a file handed over in the browser: no app calls another.

| Direction | File | Format | Who writes it | Who reads it |
|---|---|---|---|---|
| In | Services, repositories and their types | as each language writes them | The user's project, or DB2CRUD | CRUD2Controller (`core/importers/code/`) |
| In | `crud-contract.json` | `crud-contract` | DB2CRUD, in every generated project | CRUD2Controller (`core/importers/contract/`) |
| In | `sessionStorage` `crud2controller.incoming` | `crud-handoff` | DB2CRUD's web, "Continue in CRUD2Controller" | CRUD2Controller's web (`core/importers/handoff/`) |
| Out | `controller-contract.json` | `controller-contract` | CRUD2Controller, in every generated project | Controller2API |

## `crud-contract` (version 1)

Defined by DB2CRUD (its `docs/interoperability.md`). Read on 2026-11-27 from DB2CRUD 0.1.0, from its writers (`web/src/core/generators/*/project.ts`) and from every contract in its shared cases (`shared/test-cases/outputs/`). A reader refuses other formats and newer versions.

How each part is used:

| Field | Use |
|---|---|
| `stack.language` | Chooses the generator. Kotlin, Rust and Swift are refused: CRUD2Controller does not write them. |
| `stack.execution` | Whether the controller methods await the services. |
| `paging` | `offset`, `cursor` or `none`: the parameters of `list` and `listByParent`. |
| `types` | Entities and `create`, `update` and `read` DTOs. The `read` DTO is the response of the controller; without one, the response DTO setting applies. |
| `types[].updates` | How an update takes its changes (`patch`, `optional`, `full`, `partial`), on the `update` type of Java, C#, PHP, Kotlin, Swift and Rust. Python and TypeScript have none: their partial objects are native. |
| `types[].fields[].type.<language>` | The type as the language spells it (`"java": "UUID"`), next to the physical `kind`. |
| `errors` | The three domain errors and where they live; the controller lets them pass. |
| `common` | Where the page and `Patch` types live. |
| `services[].entity`, `services[].key` | The entity a service works on and the fields of its key. When the entity is the resource the code found, the resource and its key become `exact`, with the contract as their reason; another entity is left alone, as the controllers are written on the code. |
| `services[].operations` | Each operation with its `kind`, `by`, `through` and `errors`. Every one is `exact`. |
| `services[].operations[].byFields` | The fields of the entity that the columns of `by` are; used as they are. |

### What the contract says since 2026-11-28

Decision 6, decided with DB2CRUD (its decision 16): DB2CRUD added `entity`, `key` and `byFields` to version 1 as optional fields, and documented `paging: "none"`, `types[].updates`, the type of each language and `types[].file`. The signature of each operation is left out: the code that goes with the contract gives it.

The contract goes with the code it describes (the Contract section of the CRUD pane): services and operations are matched by name. An operation the contract lists becomes `exact`, with its kind and the contract as its reason; the code still gives what it takes and returns. What the contract does not list keeps what the analysis of the code found. A contract written before 2026-11-28 lacks the new fields: its resource and key stay as the code gave them, and the columns of `by` are matched by their words (`category_id` ↔ `categoryId`). A contract of another language, of a newer version or that is not a crud-contract is refused, saying why.

## `crud-handoff` (version 1)

How DB2CRUD's web hands its generated project to CRUD2Controller's web (personal_web_style `patterns/tool-continuity.md`): it leaves it in `sessionStorage` under `crud2controller.incoming` and opens `/tools/CRUD2Controller/` in the same tab. Nothing travels in the URL.

```json
{
  "format": "crud-handoff",
  "version": 1,
  "from": "db2crud",
  "files": [{ "path": "src/main/java/app/ProductService.java", "content": "package app; …" }],
  "contract": "{ \"format\": \"crud-contract\", … }"
}
```

- `files` are the files of the generated project but its contract and README; `contract` is its `crud-contract.json` as text.
- CRUD2Controller reads it once when it opens and removes it at once. Anything else (another format, a newer version, an unknown sender, more than 5 MB) is ignored, as the content comes from outside the page.
- The CRUD arrives in the CRUD pane as if it had been pasted: the source files of the contract's language, without tests or configuration, one after the other; the contract goes to its section. The status line says where it came from ("CRUD received from DB2CRUD"), and it is read and validated like any other input; Clear discards it.
- The desktop version does not receive it: it has no browser. A DB2CRUD project is opened there as files.

## Mapper's conversion code

Mapper writes the code that converts one object into another. When the user gives it (the Mapper section of the CRUD pane, in the language of the CRUD), a controller calls its conversions instead of building the entity from a request, or a response from the entity, field by field: a field Mapper transforms gets its value with no `TODO`.

It is read as Mapper writes it, and as anyone would write it by hand: one object in, another out.

| Language | What is read | How the controller calls it |
|---|---|---|
| TypeScript, Python | A function of the module (`mapUserDtoToUser`, `map_user_dto_to_user`) | Imported from its file |
| Java | A static method (manual mapper), or a method of a MapStruct `@Mapper` interface | `UserDtoMapper.toUser(request)`; `Mappers.getMapper(UserDtoMapper.class).toUser(request)` |
| C# | A static method, extension methods included | `UserDtoMappings.ToUser(request)` |
| PHP | A static method | `UserDtoMapper::toUser($request)` |

A conversion is used only when exactly one goes from one type to the other. The `mapper-project` file is not read: it says how fields relate, not where the conversion lives in the user's project.

## `controller-contract` (version 1, draft)

Written at the root of every generated project. It describes the controllers exactly as written, so Controller2API can put endpoints on them without reading the code back. It has nothing of HTTP: Controller2API decides routes, verbs and status codes.

```json
{
  "format": "controller-contract",
  "version": 1,
  "stack": { "language": "java", "container": "spring", "execution": "sync" },
  "paging": "offset",
  "types": [],
  "errors": [
    { "kind": "notFound", "name": "NotFoundException", "module": "app.errors" },
    { "kind": "conflict", "name": "ConflictException", "module": "app.errors" },
    { "kind": "validation", "name": "ValidationFailedException", "module": "app.errors" }
  ],
  "controllers": [
    {
      "name": "ProductController",
      "module": "app.controllers",
      "resource": "Product",
      "key": [{ "name": "id", "type": { "kind": "integer", "java": "Long" } }],
      "operations": [
        {
          "name": "getProduct",
          "kind": "get",
          "parameters": [{ "name": "id", "role": "key", "type": { "kind": "integer", "java": "Long" } }],
          "returns": { "type": "ProductRead", "shape": "one" },
          "errors": ["notFound"],
          "todo": false
        }
      ]
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `stack.container` | The dependency container the controllers are registered in (`spring`, `aspnet`, `nestjs`, `laravel`, `symfony`), or `none` when they are built by hand. |
| `types` | The types the controllers take and return, in the shape of the `crud-contract` types. |
| `controllers[].resource`, `key` | The entity a controller manages and its key, when known. |
| `operations[].kind` | The kinds of the `crud-contract`, plus `custom`. |
| `operations[].parameters[].role` | `key`, `body`, `filter`, `paging` or `other`. |
| `operations[].returns.shape` | `one`, `optional`, `many`, `page` or `none`. |
| `operations[].todo` | Whether the method keeps a pending decision. |

The draft follows Controller2API's open decisions 14 to 16; Controller2API reads it only after checking the real format here.
