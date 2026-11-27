"""The conversions the user's project already has, written by Mapper (decision 7): a function that takes one
object and gives another. A controller calls them instead of building the object field by field
(web: core/objects/conversions.ts)."""

from __future__ import annotations

import re

# Types that are not objects to convert
VALUES = {
    "string", "String", "str", "int", "long", "Long", "Integer", "number", "bool", "boolean", "Boolean", "float",
    "double", "void", "None", "array", "list", "dict", "object", "Object", "mixed", "any", "unknown",
}  # fmt: skip


def _simple(name: str) -> str:
    return re.split(r"[.\\]", name)[-1]


def _object_type(type_: dict | None) -> str | None:
    """The object type of a parameter or result, when it is one: `UserDto`, not `string` nor `List<User>`."""
    if not type_ or type_["args"] or type_["name"] in ("|", "[]"):
        return None
    name = _simple(re.sub(r"^\?", "", type_["name"]))
    return None if name in VALUES else name


def _as_conversion(method: dict, call: dict) -> dict | None:
    if method["private"] or method["constructor"] or len(method["parameters"]) != 1:
        return None
    from_ = _object_type(method["parameters"][0]["type"])
    to = _object_type(method["returns"])
    return {"from": from_, "to": to, "call": call} if from_ and to and from_ != to else None


def read_conversions(file: dict) -> list[dict]:
    """Finds the conversions a file declares: functions of a module, static methods, MapStruct mappers."""
    found = []
    for function in file.get("functions") or []:
        conversion = _as_conversion(function, {"kind": "function", "name": function["name"]})
        if conversion:
            found.append(conversion)
    for type_ in file["types"]:
        mapstruct = type_["kind"] == "interface" and any(
            _simple(annotation["name"]) == "Mapper" for annotation in type_["annotations"]
        )
        for method in type_["methods"]:
            if not mapstruct and not method["static"]:
                continue
            kind = "mapstruct" if mapstruct else "static"
            conversion = _as_conversion(method, {"kind": kind, "owner": type_["name"], "name": method["name"]})
            if conversion:
                found.append(conversion)
    return found


def conversion_between(conversions: list[dict], from_: str, to: str) -> dict | None:
    """The conversion from one type to another, when exactly one says so."""
    matching = [conversion for conversion in conversions if conversion["from"] == from_ and conversion["to"] == to]
    return matching[0] if len(matching) == 1 else None
