"""Relates the objects a program shows outside (`ProductRequest`, `ProductResponse`) to the resources of its
components and their fields to the fields of the resource's type (decision 7, with DB2CRUD's rules)
(web: core/objects/match.ts)."""

from __future__ import annotations

from ..analysis.resource import resource_stem
from ..analysis.words import camel, words

IN_WORDS = {"request", "input", "command"}
OUT_WORDS = {"response", "output"}


def direction_of(name: str) -> str:
    """The direction a name says by its last words: `CreateProductRequest` goes in."""
    for word in reversed(words(name)):
        if word in IN_WORDS:
            return "in"
        if word in OUT_WORDS:
            return "out"
    return "both"


def _normalized(name: str) -> str:
    return camel(words(name))


def match_objects(objects: list[dict], analysis: dict) -> list[dict]:
    """Relates each object to a component and its fields to the fields of the component's resource."""
    matches = []
    for object_ in objects:
        if object_["kind"] == "enum":
            continue
        direction = direction_of(object_["name"])
        wanted = resource_stem(object_["name"])
        # `CreateProductRequest`: a verb before the resource is a use too
        candidates = [
            item
            for item in analysis["components"]
            if item["resource"]
            and (
                resource_stem(item["resource"]["name"]) == wanted
                or wanted.endswith(f" {resource_stem(item['resource']['name'])}")
            )
        ]
        # Controllers call the service when there is one: its repository is behind it
        services = [item for item in candidates if item["component"]["role"] == "service"]
        chosen = services or candidates
        if not chosen:
            matches.append(
                {"object": object_, "direction": direction, "component": None, "confidence": "none", "fields": []}
            )
            continue
        target = chosen[0]
        resource_type = target["resource"]["type"]
        resource_fields = [field for field in resource_type["fields"] if not field["static"]] if resource_type else []
        fields = []
        for field in object_["fields"]:
            if field["static"]:
                continue
            found = next(
                (candidate for candidate in resource_fields if candidate["name"] == field["name"]), None
            ) or next(
                (
                    candidate
                    for candidate in resource_fields
                    if _normalized(candidate["name"]) == _normalized(field["name"])
                ),
                None,
            )
            fields.append(
                {
                    "field": field["name"],
                    "target": found["name"] if found else None,
                    "confidence": "exact" if found else "review",
                }
            )
        matches.append(
            {
                "object": object_,
                "direction": direction,
                "component": target["component"]["name"],
                "confidence": "conflict" if len(chosen) > 1 else "exact",
                "fields": fields,
            }
        )
    # Several objects of one direction for one component: which one is used is the user's choice
    for match in matches:
        if not match["component"] or match["confidence"] == "conflict":
            continue
        rivals = [
            other
            for other in matches
            if other["component"] == match["component"]
            and (
                other["direction"] == match["direction"] or other["direction"] == "both" or match["direction"] == "both"
            )
        ]
        if len(rivals) > 1:
            match["confidence"] = "review"
    return matches
