"""Design pane: the proposed controllers, one card per component, which the user corrects before anything is
generated (personal_web_style patterns/preview-before-action.md). Each operation can be left out, given another
kind, or confirmed when it waits for review; what waits is listed first and never applied on its own. Every edit
can be undone, and Reset goes back to what was detected. Mirrors web/src/components/design/DesignPane.tsx.

The content is rebuilt on every change of the design; the control that had the focus gets it back by its
accessible name, so a keyboard user does not lose their place.
"""

from PySide6.QtWidgets import (
    QApplication,
    QCheckBox,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLayout,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from .i18n import I18n
from .pane import Pane
from .session import Session
from .widgets import badge, clear_layout, combo, confidence_badge, mono, muted, set_role, small_button

KINDS = ("create", "get", "list", "update", "delete", "find", "listByParent", "link", "unlink", "custom")


def _waits(state: str | None) -> bool:
    return state in ("review", "conflict")


class DesignPane(Pane):
    def __init__(self, i18n: I18n, session: Session):
        super().__init__()
        self._i18n = i18n
        self._session = session
        # The folded parts the user opened: the review boxes and the inherited operations of each component
        self._open: set[str] = set()

        self.undo_button = QPushButton()
        self.undo_button.clicked.connect(session.undo)
        self.redo_button = QPushButton()
        self.redo_button.clicked.connect(session.redo)
        self.reset_button = QPushButton()
        self.reset_button.clicked.connect(session.reset_design)
        for button in (self.undo_button, self.redo_button, self.reset_button):
            self.header.addWidget(button)

        self.scroll = QScrollArea()
        self.scroll.setWidgetResizable(True)
        self.scroll.setFrameShape(QFrame.Shape.NoFrame)
        self.content = QWidget()
        self.content_layout = QVBoxLayout(self.content)
        self.content_layout.setContentsMargins(14, 10, 14, 14)
        self.content_layout.setSpacing(12)
        # The content keeps its own height and scrolls, instead of being squeezed into the visible area
        self.content_layout.setSizeConstraint(QLayout.SizeConstraint.SetMinAndMaxSize)
        self.scroll.setWidget(self.content)
        self.body.addWidget(self.scroll, 1)

        self.status = QLabel()
        self.status.setWordWrap(True)
        self.footer.addWidget(self.status, 1)

        i18n.changed.connect(self.refresh)
        session.design_changed.connect(self.refresh)
        self.refresh()

    def _toggle(self, key: str) -> None:
        self._open ^= {key}
        self.refresh()

    # Display

    def refresh(self) -> None:
        t = self._i18n.t
        session = self._session
        design = session.design
        self.title.setText(t.workspace_parts["design"])
        self.undo_button.setText(t.undo)
        self.undo_button.setToolTip(t.undo_shortcut)
        self.undo_button.setEnabled(session.can_undo)
        self.redo_button.setText(t.redo)
        self.redo_button.setToolTip(t.redo_shortcut)
        self.redo_button.setEnabled(session.can_redo)
        self.reset_button.setText(t.reset)
        self.reset_button.setEnabled(bool(design and design["edited"]))

        focused = QApplication.focusWidget()
        focused_name = focused.accessibleName() if focused and self.content.isAncestorOf(focused) else None
        clear_layout(self.content_layout)
        total = session.pending
        if not design or not design["components"]:
            self.content_layout.addWidget(muted(t.design_waiting))
        else:
            self._review(design)
            for item in design["components"]:
                self.content_layout.addWidget(self._card(item))
        self.content_layout.addStretch()
        if focused_name:
            for widget in self.content.findChildren(QWidget):
                if widget.accessibleName() == focused_name and widget.isVisibleTo(self.content):
                    widget.setFocus()
                    break

        self.status.setText(t.pending_summary(total) if total > 0 else "")
        set_role(self.status, "warning" if total > 0 else "muted")

    def _folded(self, key: str, summary: str, names: list[str]) -> QFrame:
        """A review box: its summary with the count, and the list it folds."""
        box = QFrame()
        box.setObjectName("reviewBox")
        layout = QVBoxLayout(box)
        layout.setContentsMargins(12, 8, 12, 8)
        layout.setSpacing(4)
        opened = key in self._open
        toggle = QPushButton(f"{'▼' if opened else '▶'} {summary}")
        toggle.setProperty("link", True)
        toggle.setAccessibleName(summary)
        toggle.clicked.connect(lambda: self._toggle(key))
        layout.addWidget(toggle)
        if opened:
            for name in names:
                label = mono(name)
                set_role(label, "warning")
                label.setProperty("role", "mono")
                layout.addWidget(label)
        return box

    def _review(self, design: dict) -> None:
        """What waits for review, and the objects that relate to no resource, before the cards."""
        t = self._i18n.t
        session = self._session
        pending = [
            f"{item['component']['name']}.{operation['analysis']['operation']['name']}"
            for item in design["components"]
            for operation in item["operations"]
            if operation["included"] and _waits(operation["state"])
        ]
        waiting_objects = [
            match["object"]["name"]
            for match in session.objects
            if match["component"]
            and (
                match["confidence"] != "exact"
                or (
                    match["object"]["name"] not in session.converted
                    and any(field["confidence"] != "exact" for field in match["fields"])
                )
            )
        ]
        if session.pending > 0:
            self.content_layout.addWidget(
                self._folded("review", t.pending_summary(session.pending), [*pending, *waiting_objects])
            )
        unrelated = [match["object"]["name"] for match in session.objects if match["component"] is None]
        if unrelated:
            self.content_layout.addWidget(
                self._folded("unrelated", t.objects_without_resource(len(unrelated)), unrelated)
            )

    def _card(self, item: dict) -> QFrame:
        t = self._i18n.t
        session = self._session
        component = item["component"]
        name = component["name"]
        resource = item["analysis"]["resource"]
        card = QFrame()
        card.setObjectName("row")
        card.setAccessibleName(name)
        layout = QVBoxLayout(card)
        layout.setContentsMargins(14, 12, 14, 12)
        layout.setSpacing(8)

        header = QHBoxLayout()
        header.setSpacing(8)
        title = mono(name)
        title.setProperty("role", "method")
        header.addWidget(title)
        header.addWidget(badge(t.roles[component["role"]]))
        header.addWidget(muted(t.signal(component["signal"]), wrap=False))
        header.addStretch()
        layout.addLayout(header)

        line = QHBoxLayout()
        line.setSpacing(6)
        line.addWidget(muted(t.resource_label, wrap=False))
        if resource:
            line.addWidget(mono(resource["name"]))
            state = item["resourceState"] or resource["confidence"]
            line.addWidget(confidence_badge(t, state, t.resource_reason[resource["reason"]]))
            if _waits(item["resourceState"]):
                confirm = small_button(t.confirm)
                confirm.setAccessibleName(f"{t.confirm} {t.resource_label} {name}")
                confirm.clicked.connect(lambda: session.confirm_resource(name))
                line.addWidget(confirm)
            line.addWidget(muted(t.key_label, wrap=False))
            key = resource.get("key")
            if key:
                fields = ", ".join(key["fields"]) or (key["type"]["name"] if key.get("type") else "")
                line.addWidget(mono(fields))
                line.addWidget(confidence_badge(t, key["confidence"], t.key_reason[key["reason"]]))
            else:
                line.addWidget(muted(t.no_key, wrap=False))
        else:
            line.addWidget(muted(t.no_resource, wrap=False))
        line.addStretch()
        layout.addLayout(line)

        for match in (match for match in session.objects if match["component"] == name):
            layout.addLayout(self._object_line(match))

        declared = [op for op in item["operations"] if op["analysis"]["operation"]["origin"] == "declared"]
        inherited = [op for op in item["operations"] if op["analysis"]["operation"]["origin"] == "inherited"]
        if declared:
            layout.addWidget(self._operations(name, t.operations_label(name), declared))
        if inherited:
            signal = component["signal"]
            base = signal["base"] if signal["kind"] == "framework" else ""
            included = sum(1 for operation in inherited if operation["included"])
            key = f"inherited:{name}"
            opened = key in self._open
            summary = t.inherited_summary(base, included, len(inherited))
            toggle = QPushButton(f"{'▼' if opened else '▶'} {summary}")
            toggle.setProperty("link", True)
            toggle.setAccessibleName(summary)
            toggle.setToolTip(t.hide_inherited if opened else t.show_inherited)
            toggle.clicked.connect(lambda: self._toggle(key))
            layout.addWidget(toggle)
            if opened:
                layout.addWidget(self._operations(name, t.inherited_summary(base, included, len(inherited)), inherited))
        return card

    def _object_line(self, match: dict) -> QHBoxLayout:
        """An outside object of the component: which way it goes, how sure the relation is, what has no match."""
        t = self._i18n.t
        line = QHBoxLayout()
        line.setSpacing(6)
        # Mapper's code gives every field its value: none is left loose
        by_mapper = match["object"]["name"] in self._session.converted
        loose = [] if by_mapper else [field["field"] for field in match["fields"] if field["target"] is None]
        line.addWidget(mono(match["object"]["name"]))
        line.addWidget(muted(t.directions[match["direction"]], wrap=False))
        confidence = "review" if loose and match["confidence"] == "exact" else match["confidence"]
        line.addWidget(confidence_badge(t, confidence))
        if by_mapper:
            line.addWidget(muted(t.converted_by_mapper, wrap=False))
        if loose:
            missing = QLabel(t.fields_without_match(loose))
            missing.setWordWrap(True)
            set_role(missing, "warning")
            line.addWidget(missing, 1)
        line.addStretch()
        return line

    def _operations(self, component: str, label: str, operations: list[dict]) -> QWidget:
        """One row per operation: included or not, its name, what it does and how sure the reading is."""
        t = self._i18n.t
        session = self._session
        holder = QWidget()
        holder.setAccessibleName(label)
        grid = QGridLayout(holder)
        grid.setContentsMargins(0, 0, 0, 0)
        grid.setHorizontalSpacing(10)
        grid.setVerticalSpacing(4)
        for row, operation in enumerate(operations):
            name = operation["analysis"]["operation"]["name"]
            id_ = operation["id"]
            include = QCheckBox()
            include.setChecked(operation["included"])
            include.setAccessibleName(t.include_operation(name))
            include.setToolTip(t.include_operation(name))
            include.toggled.connect(lambda checked, id_=id_: session.edit(component, id_, {"included": checked}))
            grid.addWidget(include, row, 0)
            title = mono(name)
            title.setToolTip(id_)
            # Left out of the controller: dimmed, and the box above says it in text
            title.setEnabled(operation["included"])
            grid.addWidget(title, row, 1)
            kind = combo(
                [(t.kinds[item], item) for item in KINDS],
                operation["kind"],
                lambda value, id_=id_: session.edit(component, id_, {"kind": value}),
            )
            kind.setAccessibleName(t.kind_of(name))
            kind.setEnabled(operation["included"])
            grid.addWidget(kind, row, 2)
            state = QHBoxLayout()
            state.setSpacing(6)
            if _waits(operation["state"]) and operation["included"]:
                confirm = small_button(t.confirm)
                confirm.setAccessibleName(f"{t.confirm} {name}")
                confirm.clicked.connect(lambda _=False, id_=id_: session.edit(component, id_, {"confirmed": True}))
                state.addWidget(confirm)
            reasons = " ".join(t.reason(reason) for reason in operation["analysis"]["reasons"])
            state.addWidget(confidence_badge(t, operation["state"], reasons))
            state.addStretch()
            grid.addLayout(state, row, 3)
        grid.setColumnStretch(1, 1)
        return holder
