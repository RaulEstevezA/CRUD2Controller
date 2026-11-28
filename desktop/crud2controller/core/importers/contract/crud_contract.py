"""The `crud-contract.json` DB2CRUD writes next to a generated project: what each operation of each service is.
It goes with the code, which gives the signatures (web: core/importers/contract/crudContract.ts).

Since 2026-11-28 a contract also says the entity and the key of each service and the fields of `by` (`entity`,
`key`, `byFields`): they make the resource, the key and the fields `exact`. A contract written before lacks them,
and then the columns of `by` are matched by their words, as DB2CRUD names them."""

from __future__ import annotations

import json
import re

from ...analysis.analyze import count_pending
from ...analysis.words import camel, words

KINDS = {"create", "get", "list", "update", "delete", "find", "listByParent", "link", "unlink"}
ERROR_KINDS = ("notFound", "conflict", "validation")
UPDATE_STYLES = {"patch", "optional", "full", "partial"}


def _simple(name: str) -> str:
    """A type name without its package or namespace."""
    return re.split(r"[.\\]", name)[-1]


def _strings(value) -> list[str] | None:
    """The strings of a list, or None when it is not one."""
    return [item for item in value if isinstance(item, str)] if isinstance(value, list) else None


def read_crud_contract(text: str, language: str | None) -> dict:
    """Reads a `crud-contract.json` of version 1 for the language of the code it goes with."""
    try:
        data = json.loads(text)
    except ValueError:
        return {"ok": False, "error": "notJson"}
    if (
        not isinstance(data, dict)
        or data.get("format") != "crud-contract"
        or not isinstance(data.get("services"), list)
    ):
        return {"ok": False, "error": "notContract"}
    version = data.get("version")
    if not isinstance(version, int | float) or isinstance(version, bool) or version > 1:
        return {"ok": False, "error": "newerVersion"}
    stack = data.get("stack") if isinstance(data.get("stack"), dict) else {}
    contract_language = stack.get("language") if isinstance(stack.get("language"), str) else ""
    if language and contract_language != language:
        return {"ok": False, "error": "language", "language": contract_language}
    services = []
    for service in data["services"]:
        if not isinstance(service.get("name"), str) or not isinstance(service.get("operations"), list):
            continue
        operations = []
        for operation in service["operations"]:
            if not isinstance(operation.get("name"), str) or operation.get("kind") not in KINDS:
                continue
            listed = {"name": operation["name"], "kind": operation["kind"]}
            by = _strings(operation.get("by"))
            if by is not None:
                listed["by"] = by
            by_fields = _strings(operation.get("byFields"))
            if by_fields is not None:
                listed["byFields"] = by_fields
            errors = _strings(operation.get("errors"))
            if errors is not None:
                listed["errors"] = [kind for kind in errors if kind in ERROR_KINDS]
            operations.append(listed)
        read = {"name": service["name"], "operations": operations}
        if isinstance(service.get("entity"), str):
            read["entity"] = service["entity"]
        key = _strings(service.get("key"))
        if key:
            read["key"] = key
        services.append(read)
    errors = [
        {
            "kind": error["kind"],
            "name": error["name"],
            "module": error["module"] if isinstance(error.get("module"), str) else "",
        }
        for error in (data.get("errors") if isinstance(data.get("errors"), list) else [])
        if isinstance(error, dict) and error.get("kind") in ERROR_KINDS and isinstance(error.get("name"), str)
    ]
    updates = {
        type_["name"]: type_["updates"]
        for type_ in (data.get("types") if isinstance(data.get("types"), list) else [])
        if isinstance(type_, dict) and isinstance(type_.get("name"), str) and type_.get("updates") in UPDATE_STYLES
    }
    return {
        "ok": True,
        "contract": {"language": contract_language, "services": services, "errors": errors, "updates": updates},
    }


def _with_contract(resource: dict | None, service: dict) -> dict | None:
    """The resource of a component with what the contract says of its service: the entity it names makes the
    resource `exact` when the code found the same one, and the key it names makes the key `exact`. An entity the code
    did not find is left alone: the code is what the controllers are written on."""
    if not resource or not service.get("entity") or service["entity"] != resource["name"]:
        return resource
    sure = {**resource, "confidence": "exact", "reason": "contract"}
    fields = service.get("key")
    if not fields:
        return sure
    # The type of a key of one field is that field's; a key of several keeps what the code gave, if anything
    field = None
    if len(fields) == 1 and resource["type"]:
        field = next((candidate for candidate in resource["type"]["fields"] if candidate["name"] == fields[0]), None)
    key_type = (field["type"] if field else None) or (resource["key"]["type"] if resource.get("key") else None)
    return {**sure, "key": {"fields": fields, "type": key_type, "confidence": "exact", "reason": "contract"}}


def apply_crud_contract(analysis: dict, contract: dict) -> dict:
    """The analysis with what the contract says: the operations it lists get its kind, `exact`."""
    matched = 0
    components = []
    for item in analysis["components"]:
        service = next(
            (candidate for candidate in contract["services"] if candidate["name"] == item["component"]["name"]), None
        )
        if not service:
            components.append(item)
            continue
        resource = _with_contract(item["resource"], service)
        resource_type = resource["type"] if resource else None
        fields = [field["name"] for field in resource_type["fields"]] if resource_type else []
        operations = []
        for operation in item["operations"]:
            listed = next(
                (
                    candidate
                    for candidate in service["operations"]
                    if candidate["name"] == operation["operation"]["name"]
                ),
                None,
            )
            if not listed:
                operations.append(operation)
                continue
            matched += 1
            applied = {**operation, "kind": listed["kind"], "confidence": "exact", "reasons": [{"code": "contract"}]}
            applied.pop("by", None)
            # `byFields` names the fields of the entity; a contract without it gives column names (`category_id`),
            # which the entity names its way (`categoryId`)
            if listed.get("by") and len(listed.get("byFields") or []) == len(listed["by"]):
                applied["by"] = listed["byFields"]
            elif listed.get("by"):
                applied["by"] = [
                    next((field for field in fields if camel(words(field)) == camel(words(column))), column)
                    for column in listed["by"]
                ]
            # The errors it raises, with the type that carries each one; a kind without a type is left out
            errors = [
                found
                for found in (
                    next((error for error in contract.get("errors", []) if error["kind"] == kind), None)
                    for kind in listed.get("errors", [])
                )
                if found is not None
            ]
            if errors:
                applied["errors"] = errors
            # An update says how it takes its changes through the type it receives
            if listed["kind"] == "update":
                style = next(
                    (
                        contract.get("updates", {}).get(_simple(parameter["type"]["name"]))
                        for parameter in operation["operation"]["parameters"]
                        if parameter["type"] and contract.get("updates", {}).get(_simple(parameter["type"]["name"]))
                    ),
                    None,
                )
                if style:
                    applied["updates"] = style
            operations.append(applied)
        components.append({**item, "resource": resource, "operations": operations})
    return {"analysis": {"components": components, "pending": count_pending(components)}, "matched": matched}
