# Verification

Checks that the generated controllers build and pass their tests with the real tools of each language, in
Docker. A combination of language and settings is recorded as verified only after it passes here.

```bash
verification/run.sh            # every scenario
verification/run.sh java-      # the scenarios whose id starts with java-
```

Each scenario (`scenarios/index.mjs`) is a CRUD and the settings to generate its controllers with:

- **A project DB2CRUD generated**, read from its shared outputs in the sibling repository (`../DB2CRUD`, or
  `DB2CRUD_DIR`). They are real, buildable projects: services, repositories only, DTOs, several databases.
- **A hand-written project** in `projects/`, for what DB2CRUD does not write: a CRUD over a framework's
  repositories, and outside objects (`objects/`) the controllers take and return.

`generate.mjs` writes each project to `.work/<scenario>/` with the same core the web version runs, and adds
what the generated `CONTROLLERS.md` asks for: the container's library and the test libraries
(`build.mjs`). Then a runner per language (`runners/`) builds it in a clean container and runs only the
controllers' tests: the CRUD's own may need a database, and they are DB2CRUD's to verify.

Requires Node 22.6 or later and Docker. Downloads are cached in Docker volumes between runs.
