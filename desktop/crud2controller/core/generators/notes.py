"""`CONTROLLERS.md`, written next to the generated files: what was written and over what, what the user's project
needs to build and test it, the `TODO`s left and why some things were not written. The same for every language;
each generator gives its own lines (web: core/generators/notes.ts)."""

from __future__ import annotations

import re

from .texts import todo_text


def controller_notes(plan: dict, files: list[dict], naming: dict, needs: list[str], untested: list[dict]) -> dict:
    """Writes the notes of a generated project."""
    todos = [
        f"- `{naming['controller'](controller)['name']}.{naming['method'](method)}`: "
        + re.sub(r"^TODO: ", "", todo_text(todo, method), count=1)
        for controller in plan["controllers"]
        for method in controller["methods"]
        for todo in method["todos"]
    ]
    count = len(plan["controllers"])
    sections = [
        "# Controllers",
        "",
        f"Written by CRUD2Controller: {'one controller' if count == 1 else f'{count} controllers'}, one per service, "
        "or per repository when no service manages its resource. They take what the caller gives, call the CRUD and "
        "return its result. They have nothing of HTTP: Controller2API puts the endpoints on top of them, reading "
        "`controller-contract.json`.",
        "",
        "## Files",
        "",
        *(f"- `{file['path']}`" for file in files),
        "- `controller-contract.json`: the controllers as written, for Controller2API.",
        "",
        "## What the project needs",
        "",
        *(f"- {line}" for line in needs),
    ]
    if todos:
        sections += ["", "## Left to you", "", "Each one is a `TODO` in the code, where it applies.", "", *todos]
    if plan["behind"] or untested:
        sections += ["", "## Not written"]
        if plan["behind"]:
            sections += [
                "",
                *(
                    f"- No controller for `{name}`: a service manages its resource, and the controllers call the service."
                    for name in plan["behind"]
                ),
            ]
        if untested:
            sections += ["", *(f"- No tests for `{item['controller']}`: {item['reason']}" for item in untested)]
    return {"path": "CONTROLLERS.md", "content": "\n".join(sections) + "\n"}
