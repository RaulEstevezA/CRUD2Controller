"""Java types in the generated code: how a type read from the CRUD is written, and where it is imported from
(web: core/generators/java/types.ts)."""

from __future__ import annotations

import re


def _simple(name: str) -> str:
    return name.split(".")[-1]


# Names that need no import
JAVA_LANG = {
    "String", "Object", "Long", "Integer", "Short", "Byte", "Double", "Float", "Boolean", "Character", "Number",
    "Void", "Iterable", "RuntimeException", "Exception", "Comparable", "Record", "Enum",
}  # fmt: skip

PRIMITIVES = {"long", "int", "short", "byte", "double", "float", "boolean", "char", "void"}

# Where the JDK keeps the types a CRUD usually uses
JDK = {
    "List": "java.util", "Set": "java.util", "Map": "java.util", "Collection": "java.util", "Optional": "java.util",
    "UUID": "java.util", "Arrays": "java.util", "BigDecimal": "java.math", "BigInteger": "java.math",
    "LocalDate": "java.time", "LocalDateTime": "java.time", "LocalTime": "java.time", "OffsetDateTime": "java.time",
    "ZonedDateTime": "java.time", "Instant": "java.time", "Duration": "java.time", "Stream": "java.util.stream",
    "StreamSupport": "java.util.stream", "CompletableFuture": "java.util.concurrent",
}  # fmt: skip

# Spring Data's types, when the CRUD uses Spring Data
SPRING_DATA = {
    name: "org.springframework.data.domain"
    for name in ("Page", "Slice", "PageImpl", "SliceImpl", "Pageable", "PageRequest", "Sort")
}


def java_type(type_: dict) -> str:
    """Writes a type read from the CRUD as Java writes it."""
    if type_["name"] == "[]":
        return f"{java_type(type_['args'][0])}[]"
    if type_["args"]:
        return f"{type_['name']}<{', '.join(java_type(arg) for arg in type_['args'])}>"
    return type_["name"]


def is_primitive(type_: dict) -> bool:
    return type_["name"] in PRIMITIVES


class JavaImports:
    """The imports of one generated file, resolved against the CRUD and kept sorted."""

    def __init__(self, package_name: str, surface: dict, objects: dict | None) -> None:
        self.names: dict[str, None] = {}
        self.statics: dict[str, None] = {}
        self.package_name = package_name
        self.surface = surface
        self.objects = objects

    def type(self, type_: dict) -> str:
        self._use(type_)
        return java_type(type_)

    def name(self, name: str) -> str:
        self._add(name)
        return name

    def qualified(self, name: str) -> str:
        self.names[name] = None
        return _simple(name)

    def static_import(self, name: str) -> None:
        self.statics[name] = None

    def lines(self) -> list[str]:
        own = sorted(name for name in self.names if name[: name.rfind(".")] != self.package_name)
        return [f"import static {name};" for name in sorted(self.statics)] + [f"import {name};" for name in own]

    def _use(self, type_: dict) -> None:
        if type_["name"] != "[]":
            self._add(type_["name"])
        for arg in type_["args"]:
            self._use(arg)

    def _add(self, name: str) -> None:
        # A nested type of the CRUD (`Order.Line`) is imported through its outer type; a qualified name needs nothing
        outer = name.split(".")[0]
        if "." in name:
            if outer in self.surface["locations"]:
                self._add(outer)
            return
        if name in JAVA_LANG or name in PRIMITIVES or name == "?" or re.match(r"^[A-Z]$", name):
            return
        location = self.surface["locations"].get(name)
        if location is None and self.objects and any(type_["name"] == name for type_ in self.objects["types"]):
            location = {"module": self.objects["module"]}
        if location is not None:
            if location["module"] != "" and location["module"] != self.package_name:
                self.names[f"{location['module']}.{name}"] = None
            return
        imports = [*self.surface["imports"], *(self.objects["imports"] if self.objects else [])]
        explicit = next((item for item in imports if _simple(item) == name), None)
        if explicit:
            self.names[explicit] = None
            return
        if name in JDK:
            self.names[f"{JDK[name]}.{name}"] = None
        elif name in SPRING_DATA and any(item.startswith("org.springframework.data") for item in imports):
            self.names[f"{SPRING_DATA[name]}.{name}"] = None
        else:
            # Not declared nor imported by name: it may come through a wildcard import of the CRUD
            for item in imports:
                if item.endswith(".*"):
                    self.names[item] = None
