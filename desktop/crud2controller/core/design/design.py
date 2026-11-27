"""The controller design: the analysis with the user's edits applied. Edits are values kept apart from the
analysis, by component and operation id, so they survive a change of the code that keeps those names
(web: core/design/design.ts)."""

from __future__ import annotations

NO_EDITS = {"operations": {}, "confirmedResources": []}

# Kinds a framework interface gives that a controller usually offers: one of each, unless the user wrote it
BASIC_KINDS = ("create", "get", "list", "delete")

# The usual operation of each basic kind in the frameworks, preferred in this order (lower case)
PREFERRED = {
    "create": ["save", "persist", "insert", "add", "addasync", "create"],
    "get": ["findbyid", "getbyidasync", "getbyid", "findone", "findonebyid", "find", "get"],
    "list": ["findall", "listall", "listasync", "all", "list", "find"],
    "delete": ["deletebyid", "delete", "deleteasync", "remove"],
}


def operation_id(operation: dict) -> str:
    """Identifies an operation among its overloads: `findAll(Sort)` and `findAll(Pageable)` are two."""
    parameters = ", ".join(parameter["typeText"] or parameter["name"] for parameter in operation["parameters"])
    return f"{operation['name']}({parameters})"


def _default_inherited(operations: list[dict]) -> list[dict]:
    """Which inherited operations are included before any edit: the usual one of each basic kind not declared."""
    declared_kinds = {item["kind"] for item in operations if item["operation"]["origin"] == "declared"}
    chosen: list[dict] = []
    for kind in BASIC_KINDS:
        if kind in declared_kinds:
            continue
        candidates = [
            item for item in operations if item["operation"]["origin"] == "inherited" and item["kind"] == kind
        ]

        def rank(item: dict, kind: str = kind) -> int:
            name = item["operation"]["name"].lower()
            at = PREFERRED[kind].index(name) if name in PREFERRED[kind] else -1
            # Unknown names last; among equals, fewer parameters
            return (100 if at < 0 else at) * 10 + len(item["operation"]["parameters"])

        if candidates:
            chosen.append(sorted(candidates, key=rank)[0])
    return chosen


def _waits(state: str) -> bool:
    return state in ("review", "conflict")


def build_design(analysis: dict, edits: dict) -> dict:
    """Applies the edits to the analysis."""
    pending = 0
    edited = False
    components = []
    for item in analysis["components"]:
        component_edits = edits["operations"].get(item["component"]["name"], {})
        inherited = _default_inherited(item["operations"])
        resource = item["resource"]
        resource_confirmed = item["component"]["name"] in edits["confirmedResources"]
        resource_state = None
        if resource:
            resource_state = (
                "manual" if resource_confirmed and _waits(resource["confidence"]) else resource["confidence"]
            )
        if resource_state and _waits(resource_state):
            pending += 1
        if resource_state == "manual":
            edited = True
        if resource and resource.get("key") and _waits(resource["key"]["confidence"]):
            pending += 1
        operations = []
        for operation in item["operations"]:
            id_ = operation_id(operation["operation"])
            edit = component_edits.get(id_, {})
            default_included = operation["operation"]["origin"] == "declared" or any(
                operation is other for other in inherited
            )
            kind = edit.get("kind", operation["kind"])
            included = edit.get("included", default_included)
            changed = ("kind" in edit and edit["kind"] != operation["kind"]) or edit.get("confirmed") is True
            is_edited = changed or ("included" in edit and edit["included"] != default_included)
            state = "manual" if changed else operation["confidence"]
            if included and _waits(state):
                pending += 1
            if is_edited:
                edited = True
            operations.append(
                {
                    "id": id_,
                    "analysis": operation,
                    "kind": kind,
                    "state": state,
                    "included": included,
                    "edited": is_edited,
                }
            )
        components.append(
            {
                "component": item["component"],
                "analysis": item,
                "resourceState": resource_state,
                "operations": operations,
            }
        )
    return {"components": components, "pending": pending, "edited": edited}


def edit_operation(edits: dict, component: str, id_: str, change: dict) -> dict:
    """A new set of edits with one operation changed."""
    current = edits["operations"].get(component, {}).get(id_, {})
    return {
        **edits,
        "operations": {
            **edits["operations"],
            component: {**edits["operations"].get(component, {}), id_: {**current, **change}},
        },
    }


def confirm_resource(edits: dict, component: str) -> dict:
    """A new set of edits with the resource of a component confirmed."""
    if component in edits["confirmedResources"]:
        return edits
    return {**edits, "confirmedResources": [*edits["confirmedResources"], component]}
