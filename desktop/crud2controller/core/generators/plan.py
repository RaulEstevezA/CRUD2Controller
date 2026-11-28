"""The plan of the controllers, the same for every language: which controllers are written, which methods each
one has, what each method calls and converts, and the `TODO`s it keeps. Generators only spell the plan in their
language; every decision is taken here (web: core/generators/plan.ts)."""

from __future__ import annotations

import re

from ..analysis.shape import result_shape
from ..analysis.words import operation_words, words
from ..objects.conversions import conversion_between

# Kinds whose controller method is named after the kind when the controller has only one of them
NAMED_BY_KIND = ("create", "get", "list", "update", "delete")

# Kinds that write: a controller over a repository leaves a `TODO` where the service would check them
WRITES = ("create", "update", "delete", "link", "unlink")

# Futures and streams a method returns without awaiting them
UNAWAITED = re.compile(r"^(CompletableFuture|CompletionStage|Future|Mono|Flux|Uni|Multi)$")

# Words that say which operation a request is for: `CreateProductRequest` is for `create`
REQUEST_VERBS = {"create": ["create", "new", "add"], "update": ["update", "edit", "patch", "change"]}


def _simple(name: str) -> str:
    return re.split(r"[.\\]", name)[-1]


def pascal(items: list[str]) -> str:
    """The words of a type name as a capitalized name: `product response` gives `ProductResponse`."""
    return "".join(word[0].upper() + word[1:] for word in items)


def _waits(state: str) -> bool:
    return state in ("review", "conflict")


def _base_words(component: dict, resource: dict | None) -> list[str]:
    """The words of a component's name without the words of its role: `ProductService` gives `product`."""
    if resource:
        return words(resource["name"])
    items = words(component["name"])
    while len(items) > 1 and re.match(r"^(service|services|repository|repo|dao|manager|store|impl)$", items[-1]):
        items.pop()
    return items


def _find_not_found(surface: dict) -> dict | None:
    """Finds the CRUD's error for a missing row: `NotFoundException`, `NotFoundError`, `EntityNotFound`."""
    return next(
        (
            type_
            for type_ in surface["types"]
            if type_["kind"] == "class"
            and re.match(r"^(NotFound|EntityNotFound|ResourceNotFound)(Exception|Error)?$", type_["name"])
        ),
        None,
    )


def _pairs(match: dict) -> list[dict]:
    return [{"field": field["field"], "entity": field["target"]} for field in match["fields"]]


def _input_for(
    operation: dict, kind: str, resource: dict | None, requests: list[dict], conversions: list[dict]
) -> dict | None:
    """The request object a method takes instead of an entity parameter, when the user gave one for it."""
    entity = resource["type"] if resource else None
    if not entity or not requests:
        return None
    parameter = next(
        (
            index
            for index, item in enumerate(operation["parameters"])
            if item["type"] is not None and _simple(item["type"]["name"]) == entity["name"]
        ),
        -1,
    )
    if parameter < 0:
        return None
    verbs_of_kind = REQUEST_VERBS.get(kind, [])
    for_kind = [match for match in requests if any(word in verbs_of_kind for word in words(match["object"]["name"]))]
    general = [
        match
        for match in requests
        if not any(any(word in verbs for word in words(match["object"]["name"])) for verbs in REQUEST_VERBS.values())
    ]
    chosen = for_kind if for_kind else general
    # Two requests for the same method: the user chooses, the entity stays
    if len(chosen) != 1:
        return None
    object_ = chosen[0]
    by_entity = {field["target"]: field["field"] for field in object_["fields"] if field["target"]}
    return {
        "parameter": parameter,
        "object": object_["object"],
        "entity": entity,
        "fields": [
            {"entity": field["name"], "field": by_entity.get(field["name"])}
            for field in entity["fields"]
            if not field["static"]
        ],
        "mapper": conversion_between(conversions, object_["object"]["name"], entity["name"]),
    }


def _returns_entity(result: dict, resource: dict | None) -> bool:
    return (
        bool(resource and resource["type"])
        and result["item"] is not None
        and _simple(result["item"]["name"]) == resource["type"]["name"]
        and result["shape"] != "none"
    )


def _method_names(operations: list[dict]) -> list[list[str]]:
    """The name of each controller method: the kind when it is the only one of its kind, else its own name."""

    def count(kind: str) -> int:
        return sum(1 for item in operations if item["kind"] == kind and not item["pending"])

    proposed = []
    for item in operations:
        operation, kind = item["operation"], item["kind"]
        if item["pending"]:
            proposed.append(operation_words(operation["name"]))
        elif kind in NAMED_BY_KIND and count(kind) == 1:
            proposed.append([kind])
        elif kind in ("find", "listByParent") and item["by"]:
            name = ["find" if kind == "find" else "list", "by"]
            for index, field in enumerate(item["by"]):
                name.extend(words(field) if index == 0 else ["and", *words(field)])
            proposed.append(name)
        else:
            proposed.append(operation_words(operation["name"]))
    # A name of fields that another method already has goes back to the operation's own
    names = [
        operation_words(operations[index]["operation"]["name"])
        if sum(1 for other in proposed if other == name) > 1 and "by" in name
        else name
        for index, name in enumerate(proposed)
    ]
    # Overloads of one name: the types of their parameters tell them apart
    result = []
    for index, name in enumerate(names):
        if sum(1 for other in names if other == name) == 1:
            result.append(name)
            continue
        types = [
            word
            for parameter in operations[index]["operation"]["parameters"]
            for word in words(_simple(parameter["type"]["name"] if parameter["type"] else parameter["name"]))
        ]
        result.append([*name, "with", *types] if types else name)
    return result


def plan_project(
    surface: dict, design: dict, objects: list[dict], settings: dict, conversions: list[dict] | None = None
) -> dict:
    """Builds the plan of every controller from the design, the outside objects and the settings."""
    conversions = conversions or []
    served = {
        item["analysis"]["resource"]["name"]
        for item in design["components"]
        if item["component"]["role"] == "service" and item["analysis"]["resource"]
    }
    behind: list[str] = []
    chosen: list[dict] = []
    for item in design["components"]:
        resource = item["analysis"]["resource"]
        if item["component"]["role"] == "repository" and resource and resource["name"] in served:
            behind.append(item["component"]["name"])
        elif any(operation["included"] for operation in item["operations"]):
            chosen.append(item)

    classes = {type_["name"] for type_ in surface["types"] if type_["kind"] == "class"}

    def refers_to_entity(type_: dict | None) -> bool:
        return bool(type_) and (
            _simple(type_["name"]) in classes or any(refers_to_entity(arg) for arg in type_["args"])
        )

    responses: dict[str, dict] = {}
    taken = {type_["name"] for type_ in surface["types"]} | {match["object"]["name"] for match in objects}

    def response_of(entity: dict) -> dict:
        """The generated response DTO of an entity, written once for all its controllers."""
        if entity["name"] not in responses:
            base = words(entity["name"])
            name = next(
                pascal([*base, ending])
                for ending in ("response", "result", "view")
                if pascal([*base, ending]) not in taken
            )
            # Relations to other entities are left out: a response carries values, not the entities behind them
            fields = [
                {"field": field["name"], "entity": field["name"]}
                for field in entity["fields"]
                if not field["static"] and not refers_to_entity(field["type"])
            ]
            responses[entity["name"]] = {
                "name": name,
                "entity": entity,
                "generated": True,
                "declaration": None,
                "fields": fields,
                "mapper": None,
            }
        return responses[entity["name"]]

    # Controller names: the resource's, or the component's when two components share a resource
    name_count: dict[str, int] = {}
    for item in chosen:
        key = " ".join(_base_words(item["component"], item["analysis"]["resource"]))
        name_count[key] = name_count.get(key, 0) + 1

    controllers = []
    for item in chosen:
        component = item["component"]
        resource = item["analysis"]["resource"]
        base = _base_words(component, resource)
        if name_count.get(" ".join(base), 0) > 1:
            name = [
                word for word in words(component["name"]) if not re.match(r"^(service|repository|repo|dao)$", word)
            ] + ["controller"]
        else:
            name = [*base, "controller"]
        only_repository = component["role"] == "repository"
        mine = [match for match in objects if match["component"] == component["name"]]
        requests = [match for match in mine if match["direction"] != "out" and match["confidence"] != "conflict"]
        response_objects = [match for match in mine if match["direction"] != "in" and match["confidence"] != "conflict"]
        user_response = None
        if len(response_objects) == 1 and resource and resource["type"]:
            user_response = {
                "name": response_objects[0]["object"]["name"],
                "entity": resource["type"],
                "generated": False,
                "declaration": response_objects[0]["object"],
                "fields": _pairs(response_objects[0]),
                "mapper": conversion_between(
                    conversions, resource["type"]["name"], response_objects[0]["object"]["name"]
                ),
            }

        included = [operation for operation in item["operations"] if operation["included"]]

        def by_of(operation: dict) -> list[str]:
            if operation["kind"] != operation["analysis"]["kind"]:
                return []
            return operation["analysis"].get("by") or []

        named = _method_names(
            [
                {
                    "operation": operation["analysis"]["operation"],
                    "kind": operation["kind"],
                    "pending": _waits(operation["state"]),
                    "by": by_of(operation),
                }
                for operation in included
            ]
        )
        methods = []
        for index, operation in enumerate(included):
            call = operation["analysis"]["operation"]
            pending = operation["state"] if _waits(operation["state"]) else None
            kind = "custom" if pending else operation["kind"]
            result = result_shape(call["returns"])
            # A future the language does not await (`CompletableFuture` in Java) is returned as it comes
            unawaited = (
                not call["async"]
                and call["returns"] is not None
                and UNAWAITED.match(_simple(call["returns"]["name"])) is not None
            )
            todos: list[dict] = []
            if pending:
                todos.append({"code": "pending", "state": pending, "proposed": operation["kind"]})
            if only_repository and kind in WRITES:
                todos.append({"code": "noService"})
            input_ = None if pending else _input_for(call, kind, resource, requests, conversions)
            # A conversion of Mapper gives every field its value: nothing is left to the user
            if input_ and not input_["mapper"]:
                todos.extend(
                    {"code": "inputField", "field": field["entity"]}
                    for field in input_["fields"]
                    if field["field"] is None
                )
            output: dict = {"kind": "none"}
            if not pending and not unawaited and _returns_entity(result, resource):
                if user_response:
                    output = {"kind": "object", "object": user_response}
                elif settings["response"] == "dto" and resource["type"]["fields"]:
                    output = {"kind": "object", "object": response_of(resource["type"])}
            if output["kind"] == "object" and not output["object"]["mapper"]:
                todos.extend(
                    {"code": "outputField", "field": field["field"]}
                    for field in output["object"]["fields"]
                    if field["entity"] is None
                )
            # What the contract says of the operation holds while the user keeps its kind
            kept = not pending and operation["kind"] == operation["analysis"]["kind"]
            method = {
                "name": named[index],
                "call": call,
                "by": by_of(operation),
                "kind": kind,
                "proposed": operation["kind"],
                "pending": pending,
                "result": result,
                "notFound": not pending and not unawaited and kind in ("get", "find") and result["shape"] == "optional",
                "errors": operation["analysis"].get("errors", []) if kept else [],
                "input": input_,
                "output": output,
                "todos": todos,
            }
            if kept and kind == "update" and operation["analysis"].get("updates"):
                method["updates"] = operation["analysis"]["updates"]
            methods.append(method)
        controllers.append(
            {
                "name": name,
                "component": component,
                "resource": resource,
                "dependency": words(component["name"]),
                "onlyRepository": only_repository,
                "methods": methods,
            }
        )

    return {
        "controllers": controllers,
        "responses": list(responses.values()),
        "notFound": {"existing": _find_not_found(surface)},
        "behind": behind,
    }
