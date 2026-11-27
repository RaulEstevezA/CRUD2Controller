"""The CRUD input of the workspace, without the interface: the code the user gives, the language they chose, the
outside objects, Mapper's code and DB2CRUD's contract; and what is read from them (web: app/crudInput.ts).

The desktop version reads several files: their texts are given as sources, each with its name."""

from __future__ import annotations

from .core.analysis.analyze import analyze_surface
from .core.importers.code.registry import detect_language, language_of, read_surface
from .core.importers.contract.crud_contract import apply_crud_contract, read_crud_contract
from .core.objects.conversions import read_conversions
from .core.objects.match import match_objects

EMPTY_INPUT = {"text": "", "language": "auto", "objects": "", "mapper": "", "contract": ""}


def read_crud(input_: dict, sources: list[dict] | None = None) -> dict:
    """Reads the input: `{"state": "empty"}` while there is no code, else the surface, its analysis, the objects
    related to it, the conversions of Mapper's code and what DB2CRUD's contract made sure of.

    `sources` are the files the desktop version opened; without them the text of the input is read."""
    text = input_.get("text", "")
    files = sources if sources else ([{"text": text}] if text.strip() != "" else [])
    if not files:
        return {"state": "empty"}
    joined = "\n".join(source["text"] for source in files)
    language_id = (
        (detect_language(joined).ID if detect_language(joined) else None)
        if input_["language"] == "auto"
        else input_["language"]
    )
    result = read_surface(files, language_id) if language_id else read_surface(files)
    surface_language = result["surface"]["language"] if result["ok"] else None
    analyzed = analyze_surface(result["surface"]) if result["ok"] else None
    # The contract, when given, says what each operation it lists is: the code says the rest
    contract = _read_contract(input_.get("contract") or "", surface_language)
    applied = apply_crud_contract(analyzed, contract["contract"]) if analyzed and contract["state"] == "read" else None
    analysis = applied["analysis"] if applied else analyzed
    if contract["state"] == "read":
        contract_state = {"state": "read", "matched": applied["matched"] if applied else 0}
    elif contract["state"] == "error":
        contract_state = contract
    else:
        contract_state = {"state": "empty"}
    return {
        "state": "read",
        "language": language_id,
        "result": result,
        "analysis": analysis,
        "objects": _read_objects(input_.get("objects") or "", surface_language, analysis),
        "mapper": _read_mapper(input_.get("mapper") or "", surface_language),
        "contract": contract_state,
    }


def _read_contract(text: str, language: str | None) -> dict:
    if text.strip() == "" or not language:
        return {"state": "empty"}
    read = read_crud_contract(text, language)
    return {"state": "read", "contract": read["contract"]} if read["ok"] else {"state": "error", "error": read}


def _read_mapper(text: str, language: str | None) -> dict:
    if text.strip() == "" or not language:
        return {"state": "empty"}
    read = language_of(language).read(text)
    if read["ok"]:
        return {"state": "read", "conversions": read_conversions(read["file"]), "file": read["file"]}
    return {"state": "error", "error": read["error"]}


def _read_objects(text: str, language: str | None, analysis: dict | None) -> dict:
    if text.strip() == "" or not language or not analysis:
        return {"state": "empty"}
    read = language_of(language).read(text)
    if read["ok"]:
        return {"state": "read", "matches": match_objects(read["file"]["types"], analysis), "file": read["file"]}
    return {"state": "error", "error": read["error"]}


def pending_objects(objects: dict, converted: set[str] | None = None) -> int:
    """Objects that wait for review: unsure of their component, or with fields that match nothing."""
    if objects["state"] != "read":
        return 0
    converted = converted or set()
    return sum(
        1
        for match in objects["matches"]
        if match["component"]
        and (
            match["confidence"] != "exact"
            or (
                match["object"]["name"] not in converted
                and any(field["confidence"] != "exact" for field in match["fields"])
            )
        )
    )


def converted_objects(read: dict) -> set[str]:
    """The objects Mapper's code converts to or from the resource of their component."""
    if (
        read["state"] != "read"
        or read["objects"]["state"] != "read"
        or read["mapper"]["state"] != "read"
        or not read["analysis"]
    ):
        return set()
    conversions = read["mapper"]["conversions"]
    resources = {
        item["component"]["name"]: item["resource"]["name"] if item["resource"] else None
        for item in read["analysis"]["components"]
    }
    converted = set()
    for match in read["objects"]["matches"]:
        resource = resources.get(match["component"]) if match["component"] else None
        if resource and any(
            (conversion["from"] == match["object"]["name"] and conversion["to"] == resource)
            or (conversion["from"] == resource and conversion["to"] == match["object"]["name"])
            for conversion in conversions
        ):
            converted.add(match["object"]["name"])
    return converted


LANGUAGE_OF_EXTENSION = {
    "py": "python",
    "pyi": "python",
    "ts": "typescript",
    "mts": "typescript",
    "cts": "typescript",
    "java": "java",
    "cs": "csharp",
    "php": "php",
}


def language_of_name(name: str) -> str | None:
    """The language a file is written in, by its extension; None when its name does not say."""
    return LANGUAGE_OF_EXTENSION.get(name[name.rfind(".") + 1 :].lower())
