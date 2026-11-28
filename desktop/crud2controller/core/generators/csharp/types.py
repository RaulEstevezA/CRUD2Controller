"""C# types in the generated code: how a type read from the CRUD is written, and the `using` directives a file
needs. A type is found in the namespace the CRUD declares it in; the names of `System` and its collections come
with the implicit usings of an SDK project; anything else comes with the usings the CRUD's own files have
(web: core/generators/csharp/types.ts)."""

from __future__ import annotations

import re

# Names that the implicit usings of an SDK project, or the language itself, already give
IMPLICIT = {
    "string", "int", "long", "short", "byte", "bool", "decimal", "double", "float", "char", "object", "void", "Guid",
    "DateTime", "DateTimeOffset", "DateOnly", "TimeOnly", "TimeSpan", "Task", "ValueTask", "List", "IList",
    "IReadOnlyList", "IEnumerable", "ICollection", "IReadOnlyCollection", "Dictionary", "IDictionary",
    "IReadOnlyDictionary", "HashSet", "ISet", "CancellationToken", "Func", "Action", "Exception", "IAsyncEnumerable",
    "Nullable", "Array",
}  # fmt: skip

# Value types, which have no `null` to stand for a missing value
VALUE_TYPES = {
    "int", "long", "short", "byte", "bool", "decimal", "double", "float", "char", "Guid", "DateTime",
    "DateTimeOffset", "DateOnly", "TimeOnly", "TimeSpan",
}  # fmt: skip


def csharp_type(type_: dict) -> str:
    """Writes a type read from the CRUD as C# writes it."""
    nullable = "?" if type_.get("nullable") else ""
    if type_["name"] == "[]":
        return f"{csharp_type(type_['args'][0])}[]{nullable}"
    if type_["args"]:
        return f"{type_['name']}<{', '.join(csharp_type(arg) for arg in type_['args'])}>{nullable}"
    return f"{type_['name']}{nullable}"


class CSharpUsings:
    """The `using` directives of one generated file, sorted as the usual style does (`System` first)."""

    def __init__(self, own: str, surface: dict, objects: dict | None) -> None:
        self.namespaces: dict[str, None] = {}
        self.own = own
        self.surface = surface
        self.objects = objects

    def type(self, type_: dict) -> str:
        """Adds what every name of a type needs; returns how the file writes it."""
        self._use(type_)
        return csharp_type(type_)

    def name(self, name: str) -> str:
        self._add(name)
        return name

    def namespace(self, name: str) -> None:
        """Adds a namespace as it is (`NSubstitute`, `Xunit`)."""
        self.namespaces[name] = None

    def lines(self) -> list[str]:
        kept = [
            name for name in self.namespaces if name != "" and name != self.own and not self.own.startswith(f"{name}.")
        ]
        return [f"using {name};" for name in sorted(kept, key=lambda name: (not name.startswith("System"), name))]

    def _use(self, type_: dict) -> None:
        if type_["name"] != "[]":
            self._add(type_["name"])
        for arg in type_["args"]:
            self._use(arg)

    def _add(self, name: str) -> None:
        outer = name.split(".")[0]
        if outer in IMPLICIT or (re.match(r"^T[A-Z]?\w*$", outer) and len(outer) <= 2):
            return
        location = self.surface["locations"].get(outer)
        if location is None and self.objects and any(type_["name"] == outer for type_ in self.objects["types"]):
            location = {"module": self.objects["module"]}
        if location is not None:
            self.namespaces[location["module"]] = None
            return
        # A type from outside the CRUD: the namespaces its files use may hold it
        for using in [*self.surface["imports"], *(self.objects["imports"] if self.objects else [])]:
            if not using.startswith("System"):
                self.namespaces[using] = None
