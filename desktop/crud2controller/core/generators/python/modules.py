"""Python modules in the generated code: where each file goes, and the `import` lines its annotations need. A name
is imported from the module of the file that declares it; the usual names of the standard library from their
module; a name whose module the input does not say is left to the user with a `TODO`
(web: core/generators/python/modules.ts)."""

from __future__ import annotations

import re

# Names that need no import
BUILTINS = {
    "int",
    "str",
    "float",
    "bool",
    "bytes",
    "list",
    "dict",
    "set",
    "frozenset",
    "tuple",
    "object",
    "None",
    "type",
    "|",
}

# Where the standard library keeps the names a CRUD's annotations use
STANDARD = {
    "Any": "typing", "Optional": "typing", "Union": "typing", "Literal": "typing", "Self": "typing",
    "Mapping": "collections.abc", "Sequence": "collections.abc", "Iterable": "collections.abc",
    "Iterator": "collections.abc", "Awaitable": "collections.abc", "Coroutine": "collections.abc",
    "AsyncIterator": "collections.abc", "datetime": "datetime", "date": "datetime", "time": "datetime",
    "timedelta": "datetime", "Decimal": "decimal", "UUID": "uuid",
}  # fmt: skip

STANDARD_MODULES = {
    "typing",
    "collections.abc",
    "datetime",
    "decimal",
    "uuid",
    "dataclasses",
    "unittest.mock",
    "asyncio",
}


def module_of_file(path: str) -> str:
    """The module of a file: `app/services/product.py` gives `app.services.product`."""
    bare = re.sub(r"\.pyi?$", "", path.replace("\\", "/"), count=1)
    parts = [part for part in bare.split("/") if part not in ("", ".")]
    # A `src` layout keeps its packages under `src/`
    if parts and parts[0] == "src" and len(parts) > 1:
        parts.pop(0)
    if parts and parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts)


class PythonImports:
    """The imports of one generated module, grouped as the usual Python style orders them.

    `extra` holds the modules of the names the generated code declares itself, and of the outside objects."""

    def __init__(self, own: str, surface: dict, extra: dict[str, str]) -> None:
        self.modules: dict[str, dict[str, None]] = {}
        self.plain: dict[str, None] = {}
        self.unknown: dict[str, None] = {}
        self.own = own
        self.surface = surface
        self.extra = extra

    def type(self, type_: dict | None, scope: str | None = None) -> None:
        """Imports every name of an annotation; a name found nowhere else is in the namespace of `scope`, the module
        the annotation was written in, and is imported from it."""
        if not type_:
            return
        self.name(type_["name"], scope)
        for arg in type_["args"]:
            self.type(arg, scope)

    def name(self, name: str, scope: str | None = None) -> str:
        """Imports a name, resolving its module."""
        bare = re.sub(r"^[\"']", "", name, count=1)
        bare = re.sub(r"[\"']$", "", bare, count=1)
        if bare in BUILTINS or "." in bare or re.match(r"^[A-Z]$", bare) or re.match(r"^[\"']", name) or bare == "":
            return bare
        imported = (self.surface["imported"].get(bare) or {}).get("module")
        # The first that says, an empty module (the top level) included
        candidates = (
            self.extra.get(bare),
            self._located(bare),
            imported if imported and not imported.startswith(".") else None,
            STANDARD.get(bare),
            scope,
        )
        module = next((candidate for candidate in candidates if candidate is not None), None)
        if module is None:
            self.unknown[bare] = None
        elif module != self.own:
            self.from_(module, bare)
        return bare

    def from_(self, module: str, name: str) -> None:
        """`from module import name`."""
        self.modules.setdefault(module, {})[name] = None

    def module(self, module: str) -> None:
        """`import module`."""
        self.plain[module] = None

    def lines(self) -> list[str]:
        """The import lines: the standard library, the libraries, the project's own modules, and a `TODO` for the
        rest."""
        entries = sorted(self.modules.items())

        def line(entry) -> str:
            return f"from {entry[0]} import {', '.join(sorted(entry[1]))}"

        groups = [
            [
                *(f"import {module}" for module in self.plain if module in STANDARD_MODULES),
                *(line(entry) for entry in entries if entry[0] in STANDARD_MODULES),
            ],
            [f"import {module}" for module in self.plain if module not in STANDARD_MODULES],
            [line(entry) for entry in entries if entry[0] not in STANDARD_MODULES],
            [f"# TODO: import {', '.join(sorted(self.unknown))} from the modules that declare them."]
            if self.unknown
            else [],
        ]
        groups = [group for group in groups if group]
        result: list[str] = []
        for index, group in enumerate(groups):
            result += group
            if index < len(groups) - 1:
                result.append("")
        return result

    def module_of(self, name: str) -> str | None:
        """The module a type of the CRUD is declared in, when its file says."""
        return self._located(name)

    def _located(self, name: str) -> str | None:
        location = self.surface["locations"].get(name)
        if not location:
            return None
        if location.get("file"):
            return module_of_file(location["file"])
        return None if location["module"] == "" else location["module"]
