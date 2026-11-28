"""What the window shows and works with: the input and what was read from it, the user's edits of the design with
their undo history, the generation settings and the generated files. Mirrors the state of web/src/App.tsx and its
hooks (useHistory, useStoredState).

Every change recomputes what depends on it and emits the signal of what changed, so the panes stay in sync. The
settings are a preference and are stored (QSettings); the code never is: it may be private.
"""

import json

from PySide6.QtCore import QObject, QSettings, Signal

from ..core.design.design import NO_EDITS, build_design, confirm_resource, edit_operation
from ..core.generators.registry import generate_project, generator_of
from ..core.generators.settings import DEFAULT_SETTINGS, normalize_settings
from ..crud_input import EMPTY_INPUT, converted_objects, pending_objects, read_crud
from ..examples import example_of

# Enough to undo a long review without keeping every change of a big design forever
HISTORY_LIMIT = 100

# Where the settings are kept, as the web version keeps them in localStorage
SETTINGS_KEY = "settings"


def _stored_settings(value) -> dict:
    """The stored settings, made consistent: a value from an older version may lack settings or hold old options."""
    try:
        stored = json.loads(value) if isinstance(value, str) else {}
    except ValueError:
        stored = {}
    return normalize_settings({**DEFAULT_SETTINGS, **(stored if isinstance(stored, dict) else {})})


class Session(QObject):
    """The state of the window. Panes read its attributes and call its methods; they never keep a copy."""

    input_changed = Signal()
    design_changed = Signal()
    output_changed = Signal()

    def __init__(self, settings: QSettings):
        super().__init__()
        self._settings = settings
        self.input = dict(EMPTY_INPUT)
        self.read = read_crud(self.input)
        # The user's edits; the design is the analysis with them applied
        self.edits = NO_EDITS
        self._past: list[dict] = []
        self._future: list[dict] = []
        self.design: dict | None = None
        self.converted: set[str] = set()
        self.pending_objects = 0
        self.settings = _stored_settings(settings.value(SETTINGS_KEY))
        self.files: list[dict] = []
        self._update()

    # Input

    def has_work(self) -> bool:
        return self.input["text"].strip() != ""

    def set_input(self, state: dict) -> None:
        """A new input; emptying it starts over, as the edits belonged to the old code."""
        if state == self.input:
            return
        if state["text"].strip() == "":
            self._restart()
        self.input = state
        self.read = read_crud(state)
        self.input_changed.emit()
        self._update()

    def load_example(self, example_id: str) -> None:
        example = example_of(example_id)
        state = {
            **EMPTY_INPUT,
            "text": example["text"],
            "language": example["language"],
            "objects": example.get("objects", ""),
        }
        self._restart()
        if state == self.input:
            # The same example again: only the edits start over
            self._update()
            return
        self.set_input(state)
        return
        self.set_input(
            {
                **EMPTY_INPUT,
                "text": example["text"],
                "language": example["language"],
                "objects": example.get("objects", ""),
            }
        )

    @property
    def language(self) -> str | None:
        """The language of the CRUD read, which the controllers are written in; None while nothing is read."""
        read = self.read
        return read["result"]["surface"]["language"] if read["state"] == "read" and read["result"]["ok"] else None

    @property
    def objects(self) -> list[dict]:
        """The outside objects and the components they relate to; empty without objects."""
        read = self.read
        return read["objects"]["matches"] if read["state"] == "read" and read["objects"]["state"] == "read" else []

    @property
    def pending(self) -> int:
        """What waits for review: the operations and resources of the design, and the objects."""
        return (self.design["pending"] if self.design else 0) + self.pending_objects

    @property
    def containers(self) -> tuple[str, ...]:
        """The containers the generator of the CRUD's language offers."""
        generator = generator_of(self.language) if self.language else None
        return tuple(generator.CONTAINERS) if generator else ("none",)

    # Design and history

    @property
    def can_undo(self) -> bool:
        return bool(self._past)

    @property
    def can_redo(self) -> bool:
        return bool(self._future)

    def _push(self, edits: dict) -> None:
        """A user change: it can be undone."""
        if edits == self.edits:
            return
        self._past.append(self.edits)
        del self._past[:-HISTORY_LIMIT]
        self._future.clear()
        self.edits = edits
        self._update()

    def edit(self, component: str, operation: str, change: dict) -> None:
        self._push(edit_operation(self.edits, component, operation, change))

    def confirm_resource(self, component: str) -> None:
        self._push(confirm_resource(self.edits, component))

    def reset_design(self) -> None:
        """Back to what was detected; it can be undone."""
        self._push(NO_EDITS)

    def undo(self) -> None:
        if self._past:
            self._future.insert(0, self.edits)
            self.edits = self._past.pop()
            self._update()

    def redo(self) -> None:
        if self._future:
            self._past.append(self.edits)
            self.edits = self._future.pop(0)
            self._update()

    def _restart(self) -> None:
        """Another code: the history starts over."""
        self._past.clear()
        self._future.clear()
        self.edits = NO_EDITS

    def _update(self) -> None:
        read = self.read
        analysis = read["analysis"] if read["state"] == "read" else None
        self.design = build_design(analysis, self.edits) if analysis else None
        self.converted = converted_objects(read)
        self.pending_objects = pending_objects(read["objects"], self.converted) if read["state"] == "read" else 0
        self.design_changed.emit()
        self._generate()

    # Generation

    def _generate(self) -> None:
        """There is no Generate button: the files follow the code, the design and the settings."""
        read = self.read
        project = None
        if read["state"] == "read" and read["result"]["ok"] and self.design:
            objects = read["objects"]
            mapper = read["mapper"]
            project = generate_project(
                read["result"]["surface"],
                self.design,
                {"matches": objects["matches"], "file": objects["file"]} if objects["state"] == "read" else None,
                self.settings,
                mapper["file"] if mapper["state"] == "read" else None,
            )
        self.files = project["files"] if project else []
        self.output_changed.emit()

    def set_settings(self, **change) -> None:
        settings = normalize_settings({**self.settings, **change})
        if settings == self.settings:
            return
        self.settings = settings
        self._settings.setValue(SETTINGS_KEY, json.dumps(settings))
        self._generate()
