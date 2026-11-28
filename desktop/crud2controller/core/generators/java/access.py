"""How the generated Java code reads a field of an object and builds an object from values: through a record's
accessors and constructor, a class's getters and setters, or its public fields (web: core/generators/java/access.ts)."""

from __future__ import annotations

import re

from ..text import LINE_WIDTH


def _capital(name: str) -> str:
    return name[0].upper() + name[1:]


def _simple(name: str) -> str:
    return name.split(".")[-1]


def same_type(a: dict, b: dict) -> bool:
    """The same type by its simple name, which is all a value can be passed by without a conversion."""
    return bool(a["type"]) and bool(b["type"]) and _simple(a["typeText"]) == _simple(b["typeText"])


def read_field(type_: dict, variable: str, field: dict) -> str | None:
    """The expression that reads a field of `variable`, or None when the type does not let it be read."""
    if type_["kind"] == "record":
        return f"{variable}.{field['name']}()"
    getter = next(
        (
            method
            for method in type_["methods"]
            if not method["private"]
            and not method["static"]
            and not method["parameters"]
            and (
                method["name"] == f"get{_capital(field['name'])}"
                or (method["name"] == f"is{_capital(field['name'])}" and field["typeText"] == "boolean")
            )
        ),
        None,
    )
    if getter:
        return f"{variable}.{getter['name']}()"
    return f"{variable}.{field['name']}" if field.get("public") else None


def _write_field(type_: dict, variable: str, field: dict, value: str) -> str | None:
    setter = next(
        (
            method
            for method in type_["methods"]
            if not method["private"]
            and not method["static"]
            and method["name"] == f"set{_capital(field['name'])}"
            and len(method["parameters"]) == 1
        ),
        None,
    )
    if setter:
        return f"{variable}.{setter['name']}({value});"
    return f"{variable}.{field['name']} = {value};" if field.get("public") else None


def _construction(type_: dict, variable: str, args: list[str]) -> list[str]:
    line = f"{type_['name']} {variable} = new {type_['name']}({', '.join(args)});"
    # Eight spaces of the method body come before it
    if len(line) + 8 <= LINE_WIDTH or len(args) < 2:
        return [line]
    return [
        f"{type_['name']} {variable} = new {type_['name']}(",
        *(f"        {arg}{',' if index < len(args) - 1 else ''}" for index, arg in enumerate(args)),
        ");",
    ]


def _empty_value(field: dict) -> str:
    if re.match(r"^(int|long|short|byte|double|float|char)$", field["typeText"]):
        return "0"
    if field["typeText"] == "boolean":
        return "false"
    return "null"


def build_object(type_: dict, variable: str, values: dict[str, str]) -> dict:
    """The statements that build an object of `type_` in `variable` from some values, by field name, and the
    fields that could not be set although they had a value."""
    fields = [field for field in type_["fields"] if not field["static"]]
    if type_["kind"] == "record":
        args = [values.get(field["name"], _empty_value(field)) for field in fields]
        return {"lines": _construction(type_, variable, args), "unset": []}
    # A constructor that takes every field by name builds it at once
    constructors = [method for method in type_["methods"] if method["constructor"] and not method["private"]]
    full = next(
        (
            constructor
            for constructor in constructors
            if constructor["parameters"]
            and all(
                any(field["name"] == parameter["name"] for field in fields) for parameter in constructor["parameters"]
            )
        ),
        None,
    )
    if full and not any(not constructor["parameters"] for constructor in constructors):
        args = [
            values.get(
                parameter["name"], _empty_value(next(field for field in fields if field["name"] == parameter["name"]))
            )
            for parameter in full["parameters"]
        ]
        return {"lines": _construction(type_, variable, args), "unset": []}
    lines = [f"{type_['name']} {variable} = new {type_['name']}();"]
    unset: list[str] = []
    for field in fields:
        value = values.get(field["name"])
        if value is None:
            continue
        statement = _write_field(type_, variable, field, value)
        if statement:
            lines.append(statement)
        else:
            unset.append(field["name"])
    return {"lines": lines, "unset": unset}


def return_object(type_: dict, variable: str, built: dict) -> list[str]:
    """`return new Type(...)` when it is built at once, else the statements and `return variable;`."""
    declaration = f"{type_['name']} {variable} = new "
    lines = built["lines"]
    at_once = lines[0].startswith(declaration) and not any(line.startswith(f"{variable}.") for line in lines)
    if not at_once:
        return [*lines, f"return {variable};"]
    return [f"return new {lines[0][len(declaration) :]}", *lines[1:]]
