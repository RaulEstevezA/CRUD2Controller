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


def _roles(method: dict, classes: set[str]) -> list[str]:
    """The role of each parameter of a method, by the kind of the method and the types of the CRUD."""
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


def _fields_of(type_: dict) -> list[dict]:
    return [
        {"name": field["name"], "type": field["typeText"] or None} for field in type_["fields"] if not field["static"]
    ]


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
                    "type": next(
                        (
                            field["typeText"]
                            for field in response["entity"]["fields"]
                            if field["name"] == pair["entity"]
                        ),
                        None,
                    ),
                }
                for pair in response["fields"]
            ],
        }
    for method in methods:
        input_, output = method["input"], method["output"]
        if input_:
            name = input_["object"]["name"]
            used[name] = {"name": name, "origin": "objects", "fields": _fields_of(input_["object"])}
        if output["kind"] == "object" and output["object"]["declaration"]:
            name = output["object"]["name"]
            used[name] = {"name": name, "origin": "objects", "fields": _fields_of(output["object"]["declaration"])}
        for parameter in method["call"]["parameters"]:
            declared = parameter["type"] and next(
                (type_ for type_ in surface["types"] if type_["name"] == _simple(parameter["type"]["name"])), None
            )
            if declared and declared["kind"] != "enum" and declared["name"] not in used:
                used[declared["name"]] = {"name": declared["name"], "origin": "crud", "fields": _fields_of(declared)}
        item = _returned(method)
        declared = (
            next((type_ for type_ in surface["types"] if type_["name"] == item), None)
            if item and output["kind"] == "none"
            else None
        )
        if declared and declared["name"] not in used:
            used[declared["name"]] = {"name": declared["name"], "origin": "crud", "fields": _fields_of(declared)}

    def operation(method: dict, classes: set[str]) -> dict:
        roles = _roles(method, classes)
        input_ = method["input"]
        parameters = []
        for index, parameter in enumerate(method["call"]["parameters"]):
            is_request = bool(input_) and index == input_["parameter"]
            parameters.append(
                {
                    "name": "request" if is_request else parameter["name"],
                    "role": roles[index],
                    "type": input_["object"]["name"] if is_request else parameter["typeText"] or None,
                    "optional": "default" in parameter or parameter.get("optional") is True,
                }
            )
        return {
            "name": naming["method"](method),
            "kind": method["kind"],
            "calls": method["call"]["name"],
            "async": method["call"]["async"],
            "parameters": parameters,
            "returns": {"type": _returned(method), "shape": "one" if method["notFound"] else method["result"]["shape"]},
            "errors": ["notFound"] if method["notFound"] else [],
            # A pending decision, or a field without a value: the method keeps a TODO
            "todo": len(method["todos"]) > 0,
        }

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
                "operations": [operation(method, classes) for method in controller["methods"]],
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
        "errors": [{"kind": "notFound", "name": naming["notFound"]["name"], "module": naming["notFound"]["module"]}],
        "controllers": controllers,
    }
    return {"path": "controller-contract.json", "content": f"{json.dumps(contract, indent=2, ensure_ascii=False)}\n"}
