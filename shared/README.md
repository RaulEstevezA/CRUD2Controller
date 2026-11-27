# Shared

Language-neutral resources used by both the web (TypeScript) and desktop (Python) versions.

## test-cases/

Cases that define the expected behavior of the core. The web suite (`web/src/core/shared.test.ts`) and the desktop suite (`desktop/tests/`) read the same files, so if one version behaves differently, its tests fail.

| Folder | What it checks |
|---|---|
| `calls/<module>.<function>.json` | Arguments of a core function and the result it gives, as JSON |

| Function | What it covers |
|---|---|
| `words.words`, `words.singular` | How names are split into words and made singular, which every rule compares |
| `shape.resultShape` | The shape of what an operation returns |
| `registry.detectLanguage` | Which language a text is written in |
| `registry.readSurface` | The code of the five languages read into the CRUD surface: the examples, the hand-written verification projects and a project of DB2CRUD in each language |
| `design.buildDesign` | The analysis with the user's edits applied |
| `pipeline.generate` | From the input of the CRUD pane (code, outside objects, Mapper's code, DB2CRUD's contract) and the settings to the generated files, with what each stage decided |

In the files, a missing key is `undefined` and `null` is `null`.

### Updating the cases

When the web version changes on purpose, write the results again from what it does now:

```bash
cd web
UPDATE_SHARED=1 npx vitest run src/core/shared.test.ts
```

Then review the diff and port the change to `desktop/` until its tests pass.

## How it maps to each version

Shared logic lives in a `core/` folder in each version, with no interface code:

- Web: `web/src/core/` (TypeScript)
- Desktop: `desktop/crud2controller/core/` (Python)

A file in one `core/` has its counterpart in the other (`analysis/operations.ts` / `analysis/operations.py`). In Python, the values are dictionaries with the same keys as the JSON.
