"""CRUD pane: where the user pastes, opens or drops the services and repositories to read, and chooses their language
or lets it be detected. Three more sections take the outside objects the controllers should take and return, the
conversions Mapper wrote for them and the crud-contract of DB2CRUD. Its footer says what was read, or where and why
it could not be. Mirrors web/src/components/crud/CrudPane.tsx, and goes further: the desktop version opens several
files at once, read together with their names and listed above the editor (the web version reads one text).

Read on this computer and never sent anywhere (personal_web_style patterns/data-input.md and patterns/validation.md).
"""

from pathlib import Path

from PySide6.QtCore import QTimer, Signal
from PySide6.QtWidgets import QFileDialog, QLabel, QListWidget, QPushButton, QTabBar

from ..core.importers.code.registry import LANGUAGES
from ..crud_input import language_of_name
from .code_view import CodeView
from .i18n import I18n
from .pane import Pane
from .session import Session
from .widgets import combo, set_role

# Larger files are refused before reading, so a file dropped by mistake does not freeze the window
MAX_FILE_BYTES = 5 * 1024 * 1024

# The sections of the pane, and what each one other than the CRUD keeps of the input
SECTIONS = ("crud", "objects", "mapper", "contract")
FIELDS = {"objects": "objects", "mapper": "mapper", "contract": "contract"}

# What Open offers to read
CODE_PATTERNS = "*.py *.pyi *.ts *.mts *.cts *.java *.cs *.php *.json *.txt"


class InputEditor(CodeView):
    """Editor that opens the files dropped on it instead of inserting their path."""

    files_dropped = Signal(list)

    def dragEnterEvent(self, event) -> None:  # noqa: N802 (Qt's name)
        if event.mimeData().hasUrls():
            event.acceptProposedAction()
        else:
            super().dragEnterEvent(event)

    def dragMoveEvent(self, event) -> None:  # noqa: N802 (Qt's name)
        if event.mimeData().hasUrls():
            event.acceptProposedAction()
        else:
            super().dragMoveEvent(event)

    def dropEvent(self, event) -> None:  # noqa: N802 (Qt's name)
        paths = [url.toLocalFile() for url in event.mimeData().urls() if url.isLocalFile()]
        if paths:
            event.acceptProposedAction()
            self.files_dropped.emit(paths)
        else:
            super().dropEvent(event)


class CrudPane(Pane):
    def __init__(self, i18n: I18n, session: Session):
        super().__init__()
        self._i18n = i18n
        self._session = session
        self._section = "crud"
        self._file_error: str | None = None
        self._updating = False

        self.language = combo([])
        self.language.activated.connect(self._choose_language)
        self.open_button = QPushButton()
        self.open_button.clicked.connect(self.choose_files)
        self.clear_button = QPushButton()
        self.clear_button.clicked.connect(self._clear)
        for widget in (self.language, self.open_button, self.clear_button):
            self.header.addWidget(widget)

        self.section_tabs = QTabBar()
        for _section in SECTIONS:
            self.section_tabs.addTab("")
        self.section_tabs.setExpanding(True)
        self.section_tabs.currentChanged.connect(self._select_section)
        self.body.addWidget(self.section_tabs)

        # The files of the CRUD, when several were opened: the one selected is in the editor
        self.file_list = QListWidget()
        self.file_list.setMaximumHeight(120)
        self.file_list.currentRowChanged.connect(self._select_file)
        self.body.addWidget(self.file_list)

        self.editor = InputEditor("text")
        self._highlighting = "text"
        self.editor.files_dropped.connect(self.open_paths)
        self.editor.textChanged.connect(self._typed)
        self.body.addWidget(self.editor, 1)

        self.status = QLabel()
        self.status.setWordWrap(True)
        self.footer.addWidget(self.status, 1)

        # Reading waits until typing pauses, so typing in a large text stays fluid
        self._timer = QTimer(self)
        self._timer.setSingleShot(True)
        self._timer.setInterval(250)
        self._timer.timeout.connect(self._commit_text)

        i18n.changed.connect(self.refresh)
        session.input_changed.connect(self.refresh)
        self.refresh()

    # The section shown

    def _text(self) -> str:
        state = self._session.input
        return state["text"] if self._section == "crud" else state.get(FIELDS[self._section]) or ""

    def _set_text(self, text: str) -> None:
        state = self._session.input
        if self._section != "crud":
            self._session.set_input({**state, FIELDS[self._section]: text})
            return
        files = state.get("files")
        if files:
            # The text edited is the selected file's
            selected = state.get("selected", 0)
            changed = [{**file, "text": text} if index == selected else file for index, file in enumerate(files)]
            self._session.set_input({**state, "text": text, "files": changed})
        else:
            self._session.set_input({**state, "text": text})

    def _select_section(self, index: int) -> None:
        self._commit_text()
        self._section = SECTIONS[index]
        self._file_error = None
        self.refresh()

    # Actions

    def _choose_language(self, index: int) -> None:
        self._session.set_input({**self._session.input, "language": self.language.itemData(index)})

    def choose_files(self) -> None:
        t = self._i18n.t
        paths, _ = QFileDialog.getOpenFileNames(
            self, t.open_dialog, "", f"{t.code_files} ({CODE_PATTERNS});;{t.all_files} (*)"
        )
        if paths:
            self.open_paths(paths)

    def open_paths(self, paths: list[str]) -> None:
        """Read on this computer: the files are never sent anywhere. Several files open in the CRUD section only."""
        t = self._i18n.t
        files = []
        for path in paths:
            file = Path(path)
            try:
                if file.stat().st_size > MAX_FILE_BYTES:
                    self._show_file_error(t.file_too_large(file.name))
                    return
                files.append({"name": file.name, "text": file.read_text(encoding="utf-8-sig")})
            except (OSError, UnicodeDecodeError):
                self._show_file_error(t.file_error(file.name))
                return
        if not files:
            return
        self._file_error = None
        state = self._session.input
        if self._section != "crud":
            self._session.set_input({**state, FIELDS[self._section]: files[0]["text"]})
            return
        # The language of the files when their names say it, as the web version does with one file
        language = next((language_of_name(file["name"]) for file in files if language_of_name(file["name"])), None)
        chosen = language or state["language"]
        if len(files) == 1:
            self._session.set_input(
                {**state, "text": files[0]["text"], "language": chosen, "files": None, "selected": 0}
            )
        else:
            self._session.set_input(
                {**state, "text": files[0]["text"], "language": chosen, "files": files, "selected": 0}
            )

    def _select_file(self, row: int) -> None:
        state = self._session.input
        if self._updating or row < 0 or not state.get("files") or row == state.get("selected"):
            return
        self._commit_text()
        state = self._session.input
        self._session.set_input({**state, "selected": row, "text": state["files"][row]["text"]})

    def set_text(self, text: str) -> None:
        """Types a text at once, as the user would; for the tests."""
        self.editor.setPlainText(text)
        self._commit_text()

    def _show_file_error(self, text: str) -> None:
        self._file_error = text
        self.refresh()

    def _clear(self) -> None:
        self._file_error = None
        state = self._session.input
        if self._section == "crud":
            self._session.set_input({**state, "text": "", "files": None, "selected": 0})
        else:
            self._session.set_input({**state, FIELDS[self._section]: ""})

    def _typed(self) -> None:
        if not self._updating:
            self._file_error = None
            self._timer.start()

    def _commit_text(self) -> None:
        self._timer.stop()
        text = self.editor.toPlainText()
        if text != self._text():
            self._set_text(text)

    # Display

    def refresh(self) -> None:
        t = self._i18n.t
        session = self._session
        state = session.input
        read = session.read
        self._updating = True
        self.title.setText(t.workspace_parts["crud"])

        options = [(t.language_auto, "auto"), *((t.language_names[language.ID], language.ID) for language in LANGUAGES)]
        self.language.clear()
        for text, value in options:
            self.language.addItem(text, value)
        self.language.setCurrentIndex(next(i for i, (_text, value) in enumerate(options) if value == state["language"]))
        self.language.setAccessibleName(t.code_language_label)
        self.language.setToolTip(t.code_language_label)
        self.open_button.setText(t.open_file)
        self.clear_button.setText(t.clear)
        self.clear_button.setEnabled(self._text() != "")

        for index, section in enumerate(SECTIONS):
            label = t.input_sections[section]
            count = None
            if read["state"] == "read" and section == "objects" and read["objects"]["state"] == "read":
                count = len(read["objects"]["matches"])
            if read["state"] == "read" and section == "mapper" and read["mapper"]["state"] == "read":
                count = len(read["mapper"]["conversions"])
            self.section_tabs.setTabText(index, f"{label} {count}" if count is not None else label)
        self.section_tabs.setAccessibleName(t.input_sections_label)

        files = (state.get("files") or []) if self._section == "crud" else []
        names = [file["name"] for file in files]
        if [self.file_list.item(row).text() for row in range(self.file_list.count())] != names:
            self.file_list.clear()
            self.file_list.addItems(names)
        if files:
            self.file_list.setCurrentRow(state.get("selected", 0))
        self.file_list.setVisible(len(files) > 1)
        self.file_list.setAccessibleName(t.files_label)

        self.editor.setPlaceholderText(getattr(t, f"{self._section}_placeholder"))
        self.editor.setAccessibleName(getattr(t, f"{self._section}_input_label"))
        # Everything is read in the language of the CRUD, but a contract is JSON
        language = read["language"] if read["state"] == "read" else None
        if language is None and state["language"] != "auto":
            language = state["language"]
        highlighting = "json" if self._section == "contract" else language or "text"
        if highlighting != self._highlighting:
            self._highlighting = highlighting
            self.editor.set_language(highlighting)
        # Text being typed is not replaced: it reaches the session once typing pauses
        if self.editor.toPlainText() != self._text() and not self._timer.isActive():
            self.editor.setPlainText(self._text())

        text, role, line = self._status()
        self.editor.highlight_error_line(line)
        self.status.setText(text)
        set_role(self.status, role)
        self._updating = False

    def _status(self) -> tuple[str, str, int | None]:
        """The footer line of the section shown, its tone, and the line of the error to highlight."""
        t = self._i18n.t
        read = self._session.read
        if self._file_error:
            return self._file_error, "error", None
        if self._section == "crud":
            if read["state"] == "empty":
                return t.crud_waiting, "muted", None
            result = read["result"]
            if not result["ok"]:
                return (*self._error(result["error"]), result["error"].get("line"))
            surface = result["surface"]
            components = surface["components"]
            if not components:
                return t.no_components, "warning", None
            services = sum(1 for component in components if component["role"] == "service")
            summary = t.read_summary(
                t.language_names[surface["language"]], services, len(components) - services, len(surface["types"])
            )
            return summary, "success", None
        wait = getattr(t, f"{self._section}_wait_crud")
        if read["state"] != "read" or not read["result"]["ok"]:
            return wait, "muted", None
        if self._section == "contract":
            contract = read["contract"]
            if contract["state"] == "empty":
                return t.contract_waiting, "muted", None
            if contract["state"] == "error":
                return t.contract_errors[contract["error"]["error"]], "error", None
            return t.contract_summary(contract["matched"]), "success" if contract["matched"] > 0 else "warning", None
        other = read[self._section]
        if other["state"] == "empty":
            return getattr(t, f"{self._section}_waiting"), "muted", None
        if other["state"] == "error":
            return (*self._error(other["error"]), other["error"].get("line"))
        if self._section == "mapper":
            if not other["conversions"]:
                return t.mapper_none, "warning", None
            return t.mapper_summary(len(other["conversions"])), "success", None
        matches = other["matches"]
        related = sum(1 for match in matches if match["component"] is not None)
        return t.objects_summary(len(matches), related), "success" if related == len(matches) else "warning", None

    def _error(self, error: dict) -> tuple[str, str]:
        """A reading error with its position first, when it has one."""
        t = self._i18n.t
        message = t.read_errors[error["code"]]
        if error.get("line") is not None:
            message = f"{t.position(error['line'], error.get('column') or 1)} · {message}"
        return message, "error"
