"""Checks that the packaged app works: run as `CRUD2Controller --smoke-test`.

PyInstaller only bundles what it sees imported, and data files only when the spec lists them, so the executable can
miss something even though every test passes. This opens the window, loads every example (which reads the
vocabularies of the languages from their JSON file) and saves the controllers as a .zip, then exits with 0.
"""

import sys

from PySide6.QtCore import QEvent, QTimer


def check(window) -> None:
    import tempfile
    import zipfile
    from pathlib import Path

    from crud2controller.examples import EXAMPLES

    session = window.session
    for example in EXAMPLES:
        session.load_example(example["id"])
        assert session.design is not None and session.files, example["id"]
    with tempfile.TemporaryDirectory() as folder:
        archive = Path(folder) / "controllers.zip"
        window.project_pane.save_zip(str(archive))
        with zipfile.ZipFile(archive) as opened:
            assert len(opened.namelist()) == len(session.files)


def main() -> None:
    from crud2controller.ui.app import create_app

    app, window = create_app([])
    window.show()

    def run() -> None:
        try:
            check(window)
        except Exception as error:
            print(f"Smoke test failed: {error!r}", file=sys.stderr, flush=True)
            app.exit(1)
        else:
            print("Smoke test passed", flush=True)
            app.exit(0)

    QTimer.singleShot(0, run)
    code = app.exec()
    # Deleted now, not when the process ends, so pending deletions never meet a window already gone
    # (on Linux that crashes the process after the test has passed)
    window.close()
    window.deleteLater()
    app.sendPostedEvents(None, QEvent.Type.DeferredDelete)
    app.processEvents()
    sys.exit(code)
