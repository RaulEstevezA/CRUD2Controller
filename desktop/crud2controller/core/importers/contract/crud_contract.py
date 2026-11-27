"""The `crud-contract.json` DB2CRUD writes next to a generated project: what each operation of each service is.
It goes with the code, which gives the signatures (web: core/importers/contract/crudContract.ts)."""

from __future__ import annotations

import json

from ...analysis.analyze import count_pending
from ...analysis.words import camel, words

KINDS = {"create", "get", "list", "update", "delete", "find", "listByParent", "link", "unlink"}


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
            read = {"name": operation["name"], "kind": operation["kind"]}
            if isinstance(operation.get("by"), list):
                read["by"] = [field for field in operation["by"] if isinstance(field, str)]
            operations.append(read)
        services.append({"name": service["name"], "operations": operations})
    return {"ok": True, "contract": {"language": contract_language, "services": services}}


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
        resource_type = item["resource"]["type"] if item["resource"] else None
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
            # `by` gives column names (`category_id`); the entity names them its way (`categoryId`)
            if listed.get("by"):
                applied["by"] = [
                    next((field for field in fields if camel(words(field)) == camel(words(column))), column)
                    for column in listed["by"]
                ]
            operations.append(applied)
        components.append({**item, "operations": operations})
    return {"analysis": {"components": components, "pending": count_pending(components)}, "matched": matched}
