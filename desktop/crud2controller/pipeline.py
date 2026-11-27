"""From the input of the CRUD pane to the generated files, as the shared cases run it (web:
core/shared.test.ts): read, analyse, apply the edits, plan and write. The interface uses the same steps."""

from __future__ import annotations

from .core.analysis.analyze import analyze_surface
from .core.design.design import build_design
from .core.importers.code.registry import read_surface


def build_design_from_sources(surface: dict, edits: dict) -> dict | None:
    """The design of some sources with the user's edits: `{"sources", "language"}`, as the shared cases give it."""
    read = read_surface(surface["sources"], surface["language"])
    return build_design(analyze_surface(read["surface"]), edits) if read["ok"] else None
