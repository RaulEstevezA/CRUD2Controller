"""TypeScript modules in the generated code: relative paths between files, written with the extension the CRUD's
own imports use (`.js` under `NodeNext`), and the `import` lines of a file. A name used only in types is imported
with `import type`; one used as a value (`new`, a call) with a plain `import`
(web: core/generators/typescript/modules.ts)."""

from __future__ import annotations

import re

# Names of the language and of its standard library: nothing to import
GLOBALS = {
    "string", "number", "boolean", "bigint", "symbol", "object", "unknown", "any", "never", "void", "undefined",
    "null", "Promise", "Array", "ReadonlyArray", "Record", "Partial", "Required", "Readonly", "Pick", "Omit", "Date",
    "Map", "Set", "Error", "Iterable", "AsyncIterable", "[]", "|", "&",
}  # fmt: skip


def import_extension(surface: dict) -> str:
    """The extension the CRUD writes in its relative imports: `.js` under `NodeNext`, `.ts`, or none."""
    relative = [item for item in surface["imports"] if item.startswith(".")]
    if any(item.endswith(".js") for item in relative):
        return ".js"
    if any(item.endswith(".ts") for item in relative):
        return ".ts"
    return ""


def relative_path(from_: str, to: str, extension: str) -> str:
    """The path to import `to` from `from_`, both relative to the project: `../services/product.js`."""
    source = from_.split("/")[:-1]
    target = re.sub(r"\.(ts|tsx|mts|cts)$", "", to, count=1).split("/")
    common = 0
    while common < len(source) and common < len(target) - 1 and source[common] == target[common]:
        common += 1
    up = len(source) - common
    path = "/".join([*(["."] if up == 0 else [".."] * up), *target[common:]])
    return f"{path}{extension}"


def _imported_file(imported: dict | None) -> str | None:
    """The file an imported name comes from, as a path of the project, or `package:<name>` for a package: a
    relative module is resolved against the file that imports it."""
    if not imported:
        return None
    if not imported["module"].startswith("."):
        return f"package:{imported['module']}"
    if not imported.get("file"):
        return None
    parts = imported["file"].split("/")[:-1]
    for part in re.sub(r"\.(js|ts|mjs|cjs)$", "", imported["module"], count=1).split("/"):
        if part == "..":
            if parts:
                parts.pop()
        elif part != ".":
            parts.append(part)
    return f"{'/'.join(parts)}.ts"


class TypeScriptImports:
    """The imports of one generated file. `extra` holds the files of the names the generated code declares itself,
    and of the outside objects."""

    def __init__(self, file: str, surface: dict, extra: dict[str, str]) -> None:
        self.modules: dict[str, dict[str, dict[str, None]]] = {}
        self.unknown: dict[str, None] = {}
        self.file = file
        self.surface = surface
        self.extension = import_extension(surface)
        self.extra = extra

    def type(self, type_: dict | None) -> None:
        """Imports every name of a type, as types."""
        if not type_:
            return
        self._add(type_["name"], "types")
        for arg in type_["args"]:
            self.type(arg)

    def type_name(self, name: str) -> str:
        """Imports a name used only in types."""
        self._add(name, "types")
        return name

    def value(self, name: str) -> str:
        """Imports a name used as a value."""
        self._add(name, "values")
        return name

    def from_package(self, module: str, name: str, kind: str = "values") -> None:
        """Imports names from a package (`vitest`, `@nestjs/common`)."""
        self._entry(module)[kind][name] = None

    def lines(self) -> list[str]:
        """The import lines: packages first, then the project's files, and a `TODO` for what has no file."""
        result = []
        for module, entry in sorted(self.modules.items(), key=lambda item: (item[0].startswith("."), item[0])):
            values, types = entry["values"], entry["types"]
            only_types = sorted(name for name in types if name not in values)
            if not values:
                result.append(f"import type {{ {', '.join(only_types)} }} from '{module}'")
                continue
            names = [*sorted(values), *(f"type {name}" for name in only_types)]
            result.append(f"import {{ {', '.join(names)} }} from '{module}'")
        if self.unknown:
            result.append(f"// TODO: import {', '.join(sorted(self.unknown))} from the files that declare them.")
        return result

    def _entry(self, module: str) -> dict:
        return self.modules.setdefault(module, {"values": {}, "types": {}})

    def _add(self, name: str, kind: str) -> None:
        outer = name.split(".")[0]
        if outer in GLOBALS or re.match(r"^[A-Z]$", outer) or re.match(r"^['\"`\d]", outer) or outer == "":
            return
        location = self.surface["locations"].get(outer)
        file = self.extra.get(outer)
        if file is None:
            file = location.get("file") if location else None
        if file is None:
            file = _imported_file(self.surface["imported"].get(outer))
        if file == self.file:
            return
        if not file:
            self.unknown[outer] = None
            return
        # A package name (`@prisma/client`) is imported as it is; a file of the project by its relative path
        module = (
            file[len("package:") :] if file.startswith("package:") else relative_path(self.file, file, self.extension)
        )
        self._entry(module)[kind][outer] = None
