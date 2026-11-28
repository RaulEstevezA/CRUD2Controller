# CRUD2Controller · Desktop

Desktop version of CRUD2Controller: Python + PySide6.

It does the same as the web version, on your computer and without a browser: it passes the same test cases from [`shared/test-cases/`](../shared/README.md), so it reads the CRUD, proposes the controllers and writes the same files exactly the same way. It goes further in one thing: it opens several files of the CRUD at once and reads them together with their names, while the web version reads one text.

What the tool does and its philosophy are in the [main README](../README_en.md).

## Download

| System | File |
|---|---|
| macOS (Apple Silicon) | [CRUD2Controller-macOS.dmg](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-macOS.dmg) |
| Windows (x64) | [CRUD2Controller-Windows.zip](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Windows.zip) |
| Windows (ARM64) | [CRUD2Controller-Windows-ARM64.zip](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Windows-ARM64.zip) |
| Linux (x64) | [CRUD2Controller-Linux.tar.gz](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Linux.tar.gz) |
| Linux (ARM64, Ubuntu 24.04 or newer) | [CRUD2Controller-Linux-ARM64.tar.gz](https://github.com/RaulEstevezA/CRUD2Controller/releases/latest/download/CRUD2Controller-Linux-ARM64.tar.gz) |

Every version is in [Releases](https://github.com/RaulEstevezA/CRUD2Controller/releases).

> [!NOTE]
> The packaged app has been built and checked on **macOS** (Apple Silicon). The Windows and Linux builds are compiled by GitHub Actions and pass the tests and an automatic start-up check, but nobody has used them on a real computer yet. If you find a problem, write to [contact.raulesteveza@gmail.com](mailto:contact.raulesteveza@gmail.com).

- **macOS:** open the `.dmg` and drag CRUD2Controller to Applications.
- **Windows:** unzip the `.zip` and run `CRUD2Controller.exe` inside the `CRUD2Controller` folder.
- **Linux:** extract with `tar -xzf CRUD2Controller-Linux.tar.gz` (or `CRUD2Controller-Linux-ARM64.tar.gz`) and run `CRUD2Controller/CRUD2Controller`. Some distributions need `libxcb-cursor0`. The ARM64 version needs a 2024 or newer distribution (glibc 2.39, like Ubuntu 24.04).

### Opening it the first time

The app is not signed (signing requires paid Apple and Microsoft accounts), so the system shows a warning the first time it is opened:

- **macOS** says it could not verify that the app is free of malware. Click **Done**, go to **System Settings → Privacy & Security**, scroll down to **Security** and click **Open Anyway**. This is only needed once.
- **Windows** shows "Windows protected your PC". Click **More info** and then **Run anyway**.

The code is the one in this repository, and the files are built by GitHub Actions ([workflow](../.github/workflows/release-desktop.yml)).

## Differences with the web version

- It opens several files of the CRUD at once (Open, or dropping them on the editor); they are listed above the editor and read together.
- It saves files where you choose instead of downloading them.
- It works without going online: there are no links to the other tools.

## Run locally

Requirements: Python 3.11 or newer.

```bash
cd desktop
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
python -m pytest                   # tests (shared cases from shared/test-cases/ and the window)
ruff check .                       # static analysis
python -m crud2controller          # run the application
```

## Build the executable

```bash
pip install -e ".[build]"
pyinstaller packaging/crud2controller.spec
dist/CRUD2Controller.app/Contents/MacOS/CRUD2Controller --smoke-test   # macOS; dist/CRUD2Controller/CRUD2Controller elsewhere
```

The result is in `dist/`: `CRUD2Controller.app` on macOS and a `CRUD2Controller` folder with the executable on Windows and Linux. PyInstaller does not cross-compile: each system is built on its own operating system. `--smoke-test` opens the window, loads every example and saves the controllers as a .zip, to check that nothing was left out of the package.

## Structure

```
crud2controller/
  core/          The same logic as web/src/core/, module by module: code readers, CRUD surface, analysis, design,
                 outside objects, contracts, the plan and the generator of each language, and export
  ui/            The window (PySide6): CRUD, design and project panes, session, texts and theme
  crud_input.py  Reading the input, as web/src/app/crudInput.ts
  pipeline.py    From the input to the files, as the shared cases run it
  examples.py    The built-in examples, the same as web/src/examples/
packaging/       PyInstaller spec, launcher, smoke test and icons
tests/           Shared cases (calls and vocabularies), examples, export and the window
```

## Developer

**Raul Estevez**

- [Personal Website](https://raulesteveza.github.io/)
- [LinkedIn Profile](https://www.linkedin.com/in/raulesteveza/)

## License

[MIT](../LICENSE)
