"""Project pane: the settings of the generated controllers, only with the containers the language offers; whether
those settings are verified; the tree of generated files with a viewer; and the ways to take them: copy, save one
file or all of them as a .zip. Everything is written on this computer. Mirrors
web/src/components/project/ProjectPane.tsx and FileTree.tsx.
"""

import re
from pathlib import Path

from PySide6.QtCore import Qt, QTimer
from PySide6.QtWidgets import (
    QApplication,
    QFileDialog,
    QHBoxLayout,
    QLabel,
    QPushButton,
    QSplitter,
    QTreeWidget,
    QTreeWidgetItem,
    QVBoxLayout,
)

from ..core.export.zip import create_zip
from ..core.generators.verified import is_verified
from .code_view import CodeView
from .i18n import I18n
from .pane import Pane, section
from .paths import in_downloads
from .session import Session
from .widgets import combo, field_label, muted, set_role

_TODO = re.compile(r"\bTODO\b")
_PATH_ROLE = Qt.ItemDataRole.UserRole

RESPONSES = ("dto", "entity")

# Name of the .zip and of its folder, as in the web version
ARCHIVE = "controllers"

# The highlighting of a generated file, by its extension. Mirrors languageOfFile in editorLanguages.ts
_BY_EXTENSION = {
    "py": "python",
    "ts": "typescript",
    "java": "java",
    "cs": "csharp",
    "php": "php",
    "json": "json",
    "md": "markdown",
    "yaml": "yaml",
    "yml": "yaml",
}


def language_of_file(path: str) -> str:
    name = path.split("/")[-1]
    extension = name[name.rfind(".") + 1 :].lower() if "." in name else ""
    return _BY_EXTENSION.get(extension, "text")


def build_tree(files: list[dict]) -> dict:
    """Folders and files as nested {"folders": {name: folder}, "files": [file]}."""
    root: dict = {"folders": {}, "files": []}
    for file in files:
        folder = root
        for part in file["path"].split("/")[:-1]:
            folder = folder["folders"].setdefault(part, {"folders": {}, "files": []})
        folder["files"].append(file)
    return root


class ProjectPane(Pane):
    def __init__(self, i18n: I18n, session: Session):
        super().__init__()
        self._i18n = i18n
        self._session = session
        self._chosen: str | None = None
        self._tree_key: tuple = ()
        # Last saved path, for the tests and the message
        self.last_saved: str | None = None

        self._copied = QTimer(self)
        self._copied.setSingleShot(True)
        self._copied.setInterval(2000)
        self._copied.timeout.connect(self.refresh)

        settings = section()
        row = QHBoxLayout(settings)
        row.setContentsMargins(14, 0, 14, 8)
        row.setSpacing(16)
        self.container_label = field_label("")
        self.container = combo([])
        self.container.activated.connect(lambda i: session.set_settings(container=self.container.itemData(i)))
        self.response_label = field_label("")
        self.response = combo([])
        self.response.activated.connect(lambda i: session.set_settings(response=self.response.itemData(i)))
        for label, control in ((self.container_label, self.container), (self.response_label, self.response)):
            field = QVBoxLayout()
            field.setSpacing(4)
            label.setBuddy(control)
            field.addWidget(label)
            field.addWidget(control)
            row.addLayout(field)
        row.addStretch()
        self.body.addWidget(settings)

        notes = section()
        notes_layout = QVBoxLayout(notes)
        notes_layout.setContentsMargins(14, 0, 14, 8)
        notes_layout.setSpacing(6)
        self.entity_notice = QLabel()
        self.entity_notice.setWordWrap(True)
        set_role(self.entity_notice, "warningBox")
        self.verified = QLabel()
        self.verified.setWordWrap(True)
        notes_layout.addWidget(self.entity_notice)
        notes_layout.addWidget(self.verified)
        self.body.addWidget(notes)

        self.empty = muted("")
        empty_holder = section()
        empty_layout = QHBoxLayout(empty_holder)
        empty_layout.setContentsMargins(14, 4, 14, 14)
        empty_layout.addWidget(self.empty)
        self._empty_holder = empty_holder
        self.body.addWidget(empty_holder)

        self.tree = QTreeWidget()
        self.tree.setHeaderHidden(True)
        self.tree.currentItemChanged.connect(self._choose)
        self.code = CodeView("text", read_only=True)
        self.browser = QSplitter(Qt.Orientation.Horizontal)
        self.browser.addWidget(self.tree)
        self.browser.addWidget(self.code)
        self.browser.setChildrenCollapsible(False)
        self.browser.setSizes([280, 900])
        self.body.addWidget(self.browser, 1)

        self.file_label = QLabel()
        self.file_label.setWordWrap(True)
        self.footer.addWidget(self.file_label, 1)
        self.copy_button = QPushButton()
        self.copy_button.clicked.connect(self.copy_file)
        self.save_file_button = QPushButton()
        self.save_file_button.clicked.connect(lambda: self.save_file())
        self.zip_button = QPushButton()
        self.zip_button.setProperty("primary", True)
        self.zip_button.clicked.connect(lambda: self.save_zip())
        for button in (self.copy_button, self.save_file_button, self.zip_button):
            self.footer.addWidget(button)

        i18n.changed.connect(self._retranslate)
        session.output_changed.connect(self.refresh)
        self._retranslate()

    # Actions

    @property
    def file(self) -> dict | None:
        """The chosen file while it exists; the notes otherwise, which say what was written and what is left."""
        files = self._session.files
        return (
            next((item for item in files if item["path"] == self._chosen), None)
            or next((item for item in files if item["path"] == "CONTROLLERS.md"), None)
            or (files[0] if files else None)
        )

    def select(self, path: str) -> None:
        self._chosen = path
        self.refresh()

    def _choose(self, item: QTreeWidgetItem | None, _previous=None) -> None:
        path = item.data(0, _PATH_ROLE) if item else None
        if path and path != self._chosen:
            self._chosen = path
            self.refresh()

    def copy_file(self) -> None:
        file = self.file
        if file:
            QApplication.clipboard().setText(file["content"])
            self.copy_button.setText(self._i18n.t.copied)
            self._copied.start()

    def save_file(self, path: str | None = None) -> None:
        file = self.file
        if not file:
            return
        name = file["path"].split("/")[-1]
        target = path or QFileDialog.getSaveFileName(self, self._i18n.t.save_file, in_downloads(name))[0]
        if target:
            Path(target).write_text(file["content"], encoding="utf-8")
            self._saved(target)

    def save_zip(self, path: str | None = None) -> None:
        files = self._session.files
        if not files:
            return
        name = f"{ARCHIVE}.zip"
        target = path or QFileDialog.getSaveFileName(self, self._i18n.t.save_file, in_downloads(name), "ZIP (*.zip)")[0]
        if target:
            archive = create_zip([{"name": f"{ARCHIVE}/{item['path']}", "content": item["content"]} for item in files])
            Path(target).write_bytes(archive)
            self._saved(target)

    def _saved(self, target: str) -> None:
        self.last_saved = target
        self.file_label.setText(self._i18n.t.saved(Path(target).name))

    # Display

    def _retranslate(self) -> None:
        self._tree_key = ()
        self.refresh()

    def _settings_form(self) -> None:
        t = self._i18n.t
        session = self._session
        settings = session.settings
        containers = session.containers
        # A container the language does not offer is not applied, as the generation does
        container = settings["container"] if settings["container"] in containers else "none"
        self.container_label.setText(t.container_label)
        self.container.clear()
        for item in containers:
            self.container.addItem(t.containers[item], item)
        self.container.setCurrentIndex(containers.index(container))
        self.container.setEnabled(len(containers) > 1)
        self.container.setAccessibleName(t.container_label)
        self.response_label.setText(t.response_label)
        self.response.clear()
        for item in RESPONSES:
            self.response.addItem(t.responses[item], item)
        self.response.setCurrentIndex(RESPONSES.index(settings["response"]))
        self.response.setAccessibleName(t.response_label)
        self.entity_notice.setText(t.entity_notice)
        self.entity_notice.setVisible(settings["response"] == "entity")
        language = session.language
        self.verified.setVisible(language is not None)
        if language is not None:
            verified = is_verified(language, {**settings, "container": container})
            self.verified.setText(t.verified if verified else t.not_verified)
            set_role(self.verified, "success" if verified else "muted")

    def _fill_tree(self, files: list[dict]) -> None:
        key = tuple(item["path"] for item in files)
        if key == self._tree_key:
            return
        self._tree_key = key
        self.tree.blockSignals(True)
        self.tree.clear()
        self.tree.setAccessibleName(self._i18n.t.file_tree_label)

        def add(parent, folder: dict) -> None:
            for name in sorted(folder["folders"], key=str.lower):
                node = QTreeWidgetItem(parent, [f"{name}/"])
                add(node, folder["folders"][name])
                node.setExpanded(True)
            for file in sorted(folder["files"], key=lambda item: item["path"].lower()):
                leaf = QTreeWidgetItem(parent, [file["path"].split("/")[-1]])
                leaf.setData(0, _PATH_ROLE, file["path"])
                leaf.setToolTip(0, file["path"])

        add(self.tree.invisibleRootItem(), build_tree(files))
        self.tree.blockSignals(False)

    def _select_in_tree(self, path: str) -> None:
        pending = [self.tree.topLevelItem(i) for i in range(self.tree.topLevelItemCount())]
        while pending:
            item = pending.pop()
            if item.data(0, _PATH_ROLE) == path:
                if self.tree.currentItem() is not item:
                    self.tree.blockSignals(True)
                    self.tree.setCurrentItem(item)
                    self.tree.blockSignals(False)
                return
            pending.extend(item.child(i) for i in range(item.childCount()))

    def refresh(self) -> None:
        t = self._i18n.t
        files = self._session.files
        file = self.file
        self.title.setText(t.workspace_parts["project"])
        self._settings_form()
        showing = bool(files)
        self.browser.setVisible(showing)
        self._empty_holder.setVisible(not showing)
        self.empty.setText(t.project_empty)
        if showing:
            self._fill_tree(files)
            if file:
                self._select_in_tree(file["path"])
                self.code.set_language(language_of_file(file["path"]))
                self.code.set_text_keeping_position(file["content"])
                self.code.setAccessibleName(t.file_label(file["path"]))
        else:
            self._tree_key = ()
            self.tree.clear()
            self.code.setPlainText("")

        todos = sum(len(_TODO.findall(item["content"])) for item in files)
        text = file["path"] if file else t.project_empty
        if files and todos > 0:
            text += f" · {t.todo_count(todos)}"
        self.file_label.setText(text)
        set_role(self.file_label, "mono" if file else "muted")
        if not self._copied.isActive():
            self.copy_button.setText(t.copy)
        self.copy_button.setEnabled(file is not None)
        self.save_file_button.setText(t.save_file)
        self.save_file_button.setEnabled(file is not None)
        self.zip_button.setText(t.save_zip(len(files)))
        self.zip_button.setEnabled(bool(files))
