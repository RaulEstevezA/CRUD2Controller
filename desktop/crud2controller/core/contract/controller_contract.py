"""The `controller-contract.json` written at the root of every generated project (docs/interoperability.md): the
controllers exactly as they were written, so Controller2API can put endpoints on them without reading the code
back. It has nothing of HTTP. Built from the plan, the same for every language; each generator only says how it
named things (web: core/contract/controllerContract.ts).

A naming is `{"controller": fn(controller) -> {"name", "module"}, "method": fn(method) -> str,
"notFound": {"name", "module"}, "responsesModule": str}`."""

from __future__ import annotations

import json
import re

from ..analysis.words import words


def _simple(name: str) -> str:
    return re.split(r"[.\\]", name)[-1]


# Parameter names and types that page a list
PAGING_NAMES = {
    "offset",
    "limit",
    "page",
    "size",
    "per page",
    "page size",
    "cursor",
    "after",
    "before",
    "skip",
    "take",
    "first",
}
PAGING_TYPES = {"Pageable", "PageRequest", "Sort", "CursorRequest"}

KEYED = ("get", "update", "delete", "link", "unlink")


def _roles(method: dict, classes: set[str], key_fields: list[str]) -> list[str]:
    """The role of each parameter of a method, by the kind of the method and the types of the CRUD. Every part of a
    composite key (`orderId, line`) is a key."""

    def said(name: str) -> str:
        return " ".join(words(name))

    result = []
    input_ = method["input"]
    kind = method["kind"]
    for index, parameter in enumerate(method["call"]["parameters"]):
        type_ = _simple(parameter["type"]["name"]) if parameter["type"] else ""
        if input_ and index == input_["parameter"]:
            result.append("body")
        elif type_ in PAGING_TYPES or " ".join(words(parameter["name"])) in PAGING_NAMES:
            result.append("paging")
        elif type_ in classes or re.match(r"^(Partial|Mapping|Record|dict|Map)$", type_):
            result.append("body")
        elif kind in KEYED and (index == 0 or (kind in ("link", "unlink") and index == 1)):
            result.append("key")
        elif kind in ("get", "update", "delete") and any(
            said(field) == said(parameter["name"]) for field in key_fields
        ):
            result.append("key")
        elif kind in ("find", "listByParent") or method["by"]:
            result.append("filter")
        else:
            result.append("other")
    return result


def _returned(method: dict) -> str | None:
    """The type a method returns, by name: its response, or the CRUD's type."""
    if method["output"]["kind"] == "object":
        return method["output"]["object"]["name"]
    item = method["result"]["item"]
    return _simple(item["name"]) if item else None


def _paging(plan: dict) -> str:
    """How a list is paged, if any list method says: by its parameters' names."""
    names = [
        " ".join(words(parameter["name"]))
        for controller in plan["controllers"]
        for method in controller["methods"]
        for parameter in method["call"]["parameters"]
    ]
    if any(name in ("cursor", "after", "before") for name in names):
        return "cursor"
    if any(name in ("offset", "skip") for name in names):
        return "offset"
    if any(name in ("page", "page size", "size", "per page") for name in names):
        return "page"
    return "none"


# What a field holds, the same in every language, so Controller2API can describe it in OpenAPI
_KIND_NAMES = {
    "string": ["string", "str", "String", "char", "Character", "CharSequence", "text"],
    "integer": [
        "int",
        "Integer",
        "long",
        "Long",
        "short",
        "Short",
        "byte",
        "Byte",
        "BigInteger",
        "Int32",
        "Int64",
        "Int16",
        "uint",
        "ulong",
        "bigint",
    ],
    "number": ["float", "Float", "double", "Double", "number", "Single"],
    "decimal": ["BigDecimal", "decimal", "Decimal"],
    "boolean": ["bool", "boolean", "Boolean"],
    "date": ["LocalDate", "date", "DateOnly"],
    "datetime": [
        "LocalDateTime",
        "Instant",
        "OffsetDateTime",
        "ZonedDateTime",
        "Date",
        "datetime",
        "DateTime",
        "DateTimeOffset",
        "DateTimeImmutable",
        "DateTimeInterface",
        "Carbon",
        "CarbonImmutable",
    ],
    "uuid": ["UUID", "Guid", "uuid", "Uuid", "UuidInterface"],
    "array": [
        "[]",
        "List",
        "list",
        "ArrayList",
        "Set",
        "set",
        "HashSet",
        "Collection",
        "Iterable",
        "IEnumerable",
        "ICollection",
        "IList",
        "IReadOnlyList",
        "Array",
        "ReadonlyArray",
        "Sequence",
        "tuple",
        "array",
    ],
}
KIND_OF_NAME = {name: kind for kind, names in _KIND_NAMES.items() for name in names}

# Wrappers that only say a value may be missing: the kind is the one of what they hold. `Patch` is DB2CRUD's field of
# an update, which may be left out
WRAPPERS = {"Optional", "Nullable", "Maybe", "Patch"}


def field_kind(type_: dict | None, classes: set[str]) -> str | None:
    """The kind of a type as written, or None when it is not known (`object` for a type of the CRUD)."""
    if not type_:
        return None
    name = _simple(type_["name"])
    if name in WRAPPERS and len(type_["args"]) == 1:
        return field_kind(type_["args"][0], classes)
    # PHP writes `Patch` without what it holds (only its docblock says it): any value
    if name == "Patch" and not type_["args"]:
        return None
    if name in KIND_OF_NAME:
        return KIND_OF_NAME[name]
    if name in classes:
        return "object"
    return None


# `String?`, `int | None`, `string | null`, `Optional[int]`: a type written as possibly missing
OPTIONAL_TEXT = r"(\?$|\|\s*(None|null|undefined)\b|^Optional\[)"


def _optional_field(field: dict) -> bool:
    """Whether a field may be left out or be null, as its declaration says."""
    if field.get("optional"):
        return True
    if field["type"] and field["type"].get("nullable"):
        return True
    name = _simple(field["type"]["name"]) if field["type"] else ""
    return (
        name in WRAPPERS or re.search(r"(\?$|\|\s*(None|null|undefined)\b|^Optional\[)", field["typeText"]) is not None
    )


def _fields_of(type_: dict, classes: set[str]) -> list[dict]:
    return [
        {
            "name": field["name"],
            "type": field["typeText"] or None,
            "kind": field_kind(field["type"], classes),
            "optional": _optional_field(field),
        }
        for field in type_["fields"]
        if not field["static"]
    ]


def _entity_field(field: dict | None, classes: set[str]) -> dict:
    """A field of the entity copied into a response: what the entity says of it, or nothing known."""
    if not field:
        return {"type": None, "kind": None, "optional": False}
    return {
        "type": field["typeText"] or None,
        "kind": field_kind(field["type"], classes),
        "optional": _optional_field(field),
    }


# Words in the name of an error type that say its kind (`ProductNotFoundException`, `DuplicateEmailError`)
ERROR_WORDS = [
    ("notFound", r"not ?found|missing|no such"),
    ("conflict", r"conflict|duplicate|already exists|exists"),
    ("validation", r"validation|invalid|illegal argument"),
]


def error_kind_of(name: str) -> str | None:
    """The kind of a declared error type, by its name; None when the name does not say it."""
    said = " ".join(words(_simple(name)))
    return next((kind for kind, pattern in ERROR_WORDS if re.search(pattern, said)), None)


def _unique(errors: list[dict]) -> list[dict]:
    seen: list[dict] = []
    for error in errors:
        if not any(other["name"] == error["name"] and other["kind"] == error["kind"] for other in seen):
            seen.append(error)
    return seen


def controller_contract(plan: dict, surface: dict, container: str, naming: dict) -> dict:
    """Writes the contract, as a generated file `{"path", "content"}`."""
    classes = {type_["name"] for type_ in surface["types"] if type_["kind"] != "enum"}
    methods = [method for controller in plan["controllers"] for method in controller["methods"]]
    async_count = sum(1 for method in methods if method["call"]["async"])
    # The types the controllers take and return: the responses written, the outside objects and the CRUD's own
    used: dict[str, dict] = {}
    for response in plan["responses"]:
        used[response["name"]] = {
            "name": response["name"],
            "origin": "generated",
            "module": naming["responsesModule"],
            "fields": [
                {
                    "name": pair["field"],
                    **_entity_field(
                        next(
                            (field for field in response["entity"]["fields"] if field["name"] == pair["entity"]),
                            None,
                        ),
                        classes,
                    ),
                }
                for pair in response["fields"]
            ],
        }
    for method in methods:
        input_, output = method["input"], method["output"]
        if input_:
            name = input_["object"]["name"]
            used[name] = {"name": name, "origin": "objects", "fields": _fields_of(input_["object"], classes)}
        if output["kind"] == "object" and output["object"]["declaration"]:
            name = output["object"]["name"]
            used[name] = {
                "name": name,
                "origin": "objects",
                "fields": _fields_of(output["object"]["declaration"], classes),
            }
        for parameter in method["call"]["parameters"]:
            declared = parameter["type"] and next(
                (type_ for type_ in surface["types"] if type_["name"] == _simple(parameter["type"]["name"])), None
            )
            if declared and declared["kind"] != "enum" and declared["name"] not in used:
                used[declared["name"]] = {
                    "name": declared["name"],
                    "origin": "crud",
                    "fields": _fields_of(declared, classes),
                }
        item = _returned(method)
        declared = (
            next((type_ for type_ in surface["types"] if type_["name"] == item), None)
            if item and output["kind"] == "none"
            else None
        )
        if declared and declared["name"] not in used:
            used[declared["name"]] = {
                "name": declared["name"],
                "origin": "crud",
                "fields": _fields_of(declared, classes),
            }

    # The domain errors: the `notFound` the controllers raise, those the CRUD's contract says, and those the
    # signatures declare (`throws DuplicateSkuException`) whose name says their kind
    not_found = {"kind": "notFound", "name": naming["notFound"]["name"], "module": naming["notFound"]["module"]}

    def errors_of(method: dict) -> list[dict]:
        found = [not_found] if method["notFound"] else []
        found.extend(method.get("errors", []))
        for thrown in method["call"]["throws"]:
            kind = error_kind_of(thrown["name"])
            name = _simple(thrown["name"])
            if kind:
                location = surface["locations"].get(name)
                found.append({"kind": kind, "name": name, "module": location["module"] if location else ""})
        return _unique(found)

    errors = _unique([not_found, *(error for method in methods for error in errors_of(method))])

    def operation(method: dict, classes: set[str], key_fields: list[str]) -> dict:
        roles = _roles(method, classes, key_fields)
        input_ = method["input"]
        parameters = []
        # The fields a lookup goes by, in the order of its filter parameters
        filters = 0
        for index, parameter in enumerate(method["call"]["parameters"]):
            is_request = bool(input_) and index == input_["parameter"]
            written = {
                "name": "request" if is_request else parameter["name"],
                "role": roles[index],
                "type": input_["object"]["name"] if is_request else parameter["typeText"] or None,
                "kind": "object" if is_request else field_kind(parameter["type"], classes),
                "optional": "default" in parameter or parameter.get("optional") is True,
            }
            if roles[index] == "filter":
                field = method["by"][filters] if filters < len(method["by"]) else None
                filters += 1
                if field:
                    written["field"] = field
            parameters.append(written)
        kinds = list(dict.fromkeys(error["kind"] for error in errors_of(method)))
        written = {
            "name": naming["method"](method),
            "kind": method["kind"],
            "calls": method["call"]["name"],
            "async": method["call"]["async"],
            "parameters": parameters,
            "returns": {"type": _returned(method), "shape": "one" if method["notFound"] else method["result"]["shape"]},
            "errors": kinds,
        }
        if method.get("updates"):
            written["updates"] = method["updates"]
        # A pending decision, or a field without a value: the method keeps a TODO
        written["todo"] = len(method["todos"]) > 0
        return written

    controllers = []
    for controller in plan["controllers"]:
        named = naming["controller"](controller)
        resource = controller["resource"]
        key = resource["key"] if resource else None
        controllers.append(
            {
                "name": named["name"],
                "module": named["module"],
                "calls": controller["component"]["name"],
                "resource": resource["name"] if resource else None,
                "key": {"fields": key["fields"], "type": _simple(key["type"]["name"]) if key["type"] else None}
                if key
                else None,
                "operations": [
                    operation(method, classes, key["fields"] if key else []) for method in controller["methods"]
                ],
            }
        )
    if async_count == 0:
        execution = "sync"
    elif async_count == len(methods):
        execution = "async"
    else:
        execution = "mixed"
    contract = {
        "format": "controller-contract",
        "version": 1,
        "stack": {"language": surface["language"], "container": container, "execution": execution},
        "paging": _paging(plan),
        "types": list(used.values()),
        "errors": errors,
        "controllers": controllers,
    }
    return {"path": "controller-contract.json", "content": f"{json.dumps(contract, indent=2, ensure_ascii=False)}\n"}
