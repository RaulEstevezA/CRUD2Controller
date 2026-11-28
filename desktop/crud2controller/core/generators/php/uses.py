"""PHP names in the generated code: the `use` statements a file needs. A class is found in the namespace the CRUD
declares it in, or as the CRUD's own files import it; the language's types and global classes need nothing
(web: core/generators/php/uses.ts)."""

from __future__ import annotations

import re

# Types of the language, which need no `use`
BUILTIN = {
    "int", "string", "float", "bool", "array", "iterable", "callable", "object", "mixed", "void", "null", "never",
    "self", "static", "true", "false", "list", "|", "&", "[]",
}  # fmt: skip


def simple(name: str) -> str:
    return name.split("\\")[-1]


class PhpUses:
    """The `use` statements of one generated file, sorted."""

    def __init__(self, own: str, surface: dict, objects: dict | None) -> None:
        self.names: dict[str, None] = {}
        self.own = own
        self.surface = surface
        self.objects = objects

    def type(self, type_: dict | None) -> None:
        """Adds every class of a type."""
        if not type_:
            return
        self.name(type_["name"])
        for arg in type_["args"]:
            self.type(arg)

    def name(self, name: str) -> str:
        """Adds a class by its name; a qualified name (`\\DateTimeImmutable`) is written as it is."""
        if name.lower() in BUILTIN or "\\" in name:
            return name
        location = self.surface["locations"].get(name)
        if location is None and self.objects and any(type_["name"] == name for type_ in self.objects["types"]):
            location = {"module": self.objects["module"]}
        if location is not None:
            if location["module"] not in ("", self.own):
                self.names[f"{location['module']}\\{name}"] = None
            return name
        imports = [*self.surface["imports"], *(self.objects["imports"] if self.objects else [])]
        imported = next((item for item in imports if simple(item) == name), None)
        if imported:
            self.names[re.sub(r"^\\", "", imported, count=1)] = None
        return name

    def qualified(self, name: str) -> str:
        """Adds a qualified name as it is (`PHPUnit\\Framework\\TestCase`)."""
        self.names[name] = None
        return simple(name)

    def lines(self) -> list[str]:
        return [f"use {name};" for name in sorted(self.names)]
