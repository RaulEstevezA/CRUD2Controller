"""The TypeScript generator: a `controllers` folder next to the CRUD's layers, with one file per controller, the
response interfaces and the functions that build them, the `notFound` error when the CRUD has none, and the Vitest
tests (web: core/generators/typescript/)."""

from __future__ import annotations

import re

from ...analysis.words import camel, words
from ..text import lines
from ..texts import article
from .controller import controller_file, controller_name, jsdoc, method_name, response_function, response_literal
from .modules import TypeScriptImports
from .tests import test_file

LANGUAGE = "typescript"

CONTAINERS = ("none", "nestjs")

# Folders that name a layer: the controllers go in a sibling `controllers` folder
LAYER = re.compile(r"^(services?|repositor(y|ies)|repos?|daos?|persistence|data|domain)$")

# Words of a file name that say its layer: `product.service.ts` gives `product.controller.ts`
ROLE = re.compile(r"^(service|repository|repo|dao)$")


def _controllers_folder(file: str | None) -> str:
    if not file:
        return "src/controllers"
    parts = file.replace("\\", "/").split("/")[:-1]
    if parts and LAYER.match(parts[-1]):
        parts.pop()
    return "/".join([*parts, "controllers"])


def _controller_file_name(controller: dict, file: str | None) -> str:
    """The file name of a controller: the component's with `controller` for its layer, else its resource's."""
    own = re.sub(r"\.(ts|mts|cts)$", "", file.replace("\\", "/").split("/")[-1], count=1) if file else ""
    if own not in ("", "index"):
        # `product.service` and `product-service` keep their style; `product` stays as it is
        separator = next((candidate for candidate in (".", "-", "_") if candidate in own), None)
        if separator:
            parts = own.split(separator)
            if ROLE.match(parts[-1].lower()):
                return f"{separator.join([*parts[:-1], 'controller'])}.ts"
        kept = [word for word in words(own) if not ROLE.match(word)]
        if kept:
            return f"{own if len(kept) == len(words(own)) else camel(kept)}.ts"
    return f"{'-'.join(words(' '.join(controller['name'][:-1])))}.ts"


def _source_of(input_: dict, controller: dict) -> str | None:
    location = input_["surface"]["locations"].get(controller["component"]["name"])
    return location.get("file") if location else None


def _responses_file(responses: list[dict], path: str, input_: dict, extra: dict[str, str]) -> str:
    """The interfaces of the responses and the functions that build them from the entities."""
    imports = TypeScriptImports(path, input_["surface"], extra)
    blocks = []
    for response in responses:
        entity = response["entity"]
        imports.type_name(entity["name"])
        variable = camel(words(entity["name"]))
        fields = []
        for pair in response["fields"]:
            field = next(candidate for candidate in entity["fields"] if candidate["name"] == pair["entity"])
            imports.type(field["type"])
            fields.append(f"  {pair['field']}{'?' if field.get('optional') else ''}: {field['typeText'] or 'unknown'}")
        value = response_literal(response, variable)
        returned = value["text"] if value["complete"] else f"{value['text']} as {response['name']}"
        blocks.append(
            [
                "",
                *jsdoc(
                    f"What the controllers return of {article(entity['name'])}: its values, apart from the entity.", ""
                ),
                f"export interface {response['name']} {{",
                *fields,
                "}",
                "",
                *jsdoc(f"The response of {article(entity['name'])}.", ""),
                f"export function {response_function(response)}({variable}: {entity['name']}): {response['name']} {{",
                *(f"  {todo}" for todo in value["todos"]),
                f"  return {returned}",
                "}",
            ]
        )
    text = lines(
        "/** What the controllers return of each entity: its values, apart from the entity. */", imports.lines(), blocks
    )
    return f"{text}\n"


ERRORS = """/** What the controllers throw when the CRUD finds nothing. */

/** No row has the key a controller was given. */
export class NotFoundError extends Error {
  constructor(
    readonly resource: string,
    readonly key: unknown,
  ) {
    super(`No ${resource} has the key ${JSON.stringify(key)}`)
    this.name = 'NotFoundError'
  }
}
"""


def _own_not_found(input_: dict) -> dict | None:
    """How the CRUD's own `notFound` error is built, by its constructor; None when none fits."""
    existing = input_["plan"]["notFound"]["existing"]
    if not existing:
        return None
    name = existing["name"]
    constructor = next((method for method in existing["methods"] if method["constructor"]), None)
    required = (
        sum(
            1 for parameter in constructor["parameters"] if not parameter.get("optional") and "default" not in parameter
        )
        if constructor
        else 0
    )
    if required == 2:
        return {"name": name, "create": lambda resource, key: f"new {name}('{resource}', {key})"}
    if required <= 1:
        return {
            "name": name,
            "create": lambda resource, key: f"new {name}(`No {resource} has the key ${{JSON.stringify({key})}}`)",
        }
    return None


def naming(input_: dict) -> dict:
    plan, surface = input_["plan"], input_["surface"]
    controllers = plan["controllers"]
    folder = _controllers_folder(_source_of(input_, controllers[0]) if controllers else None)
    own = _own_not_found(input_)
    existing = plan["notFound"]["existing"]
    if own and existing:
        location = surface["locations"].get(existing["name"])
        file = location.get("file") if location else None
        not_found = {"name": existing["name"], "module": file if file is not None else ""}
    else:
        not_found = {"name": "NotFoundError", "module": f"{folder}/errors.ts"}
    return {
        "controller": lambda controller: {
            "name": controller_name(controller),
            "module": f"{folder}/{_controller_file_name(controller, _source_of(input_, controller))}",
        },
        "method": method_name,
        "notFound": not_found,
        "responsesModule": f"{folder}/responses.ts",
    }


def needs(settings: dict) -> list[str]:
    items = [
        "Vitest (`vitest`), as a development dependency, for the tests.",
        settings["container"] == "nestjs"
        and "NestJS (`@nestjs/common` and `reflect-metadata`), for `@Injectable()`, with `experimentalDecorators` and `emitDecoratorMetadata` in `tsconfig.json`.",
    ]
    return [item for item in items if isinstance(item, str)]


def untested(plan: dict) -> list[dict]:
    return []


def generate(input_: dict) -> list[dict]:
    plan = input_["plan"]
    if not plan["controllers"]:
        return []
    folder = _controllers_folder(_source_of(input_, plan["controllers"][0]))
    names: dict[int, str] = {}
    for controller in plan["controllers"]:
        name = _controller_file_name(controller, _source_of(input_, controller))
        # Two components of one file get a file each, by their controller's name
        if name in names.values():
            name = f"{'-'.join(words(' '.join(controller['name'])))}.ts"
        names[id(controller)] = name

    def file_of(controller: dict) -> str:
        return f"{folder}/{names[id(controller)]}"

    own = _own_not_found(input_)
    extra: dict[str, str] = {}
    for response in plan["responses"]:
        extra[response["name"]] = f"{folder}/responses.ts"
        extra[response_function(response)] = f"{folder}/responses.ts"
    if not own:
        extra["NotFoundError"] = f"{folder}/errors.ts"
    objects = input_["objects"]
    if objects and objects.get("name"):
        for type_ in objects["types"]:
            extra[type_["name"]] = objects["name"]
    project = {
        "input": input_,
        "fileOf": file_of,
        "extra": extra,
        "notFound": own
        or {"name": "NotFoundError", "create": lambda resource, key: f"new NotFoundError('{resource}', {key})"},
    }
    # Tests go in the CRUD's test folder when it has the usual one, else next to the sources
    root = "" if folder.split("/")[0] == "src" else "/".join(folder.split("/")[:-2])
    test_folder = f"{'' if root == '' else f'{root}/'}test/controllers"
    files = [
        {"path": file_of(controller), "content": controller_file(controller, project)}
        for controller in plan["controllers"]
    ]
    if plan["responses"]:
        path = f"{folder}/responses.ts"
        files.append({"path": path, "content": _responses_file(plan["responses"], path, input_, extra)})
    if not own:
        files.append({"path": f"{folder}/errors.ts", "content": ERRORS})
    for controller in plan["controllers"]:
        test_name = re.sub(r"\.ts$", ".test.ts", names[id(controller)], count=1)
        path = f"{test_folder}/{test_name}"
        files.append({"path": path, "content": test_file(controller, project, path)})
    return files
