"""The Python generator: a `controllers` package next to the CRUD's layers, with one module per controller, the
response dataclasses, the `notFound` error when the CRUD has none, and the pytest tests
(web: core/generators/python/)."""

from __future__ import annotations

import re

from ...analysis.words import words
from ..text import lines
from ..texts import article
from .controller import (
    construction,
    controller_file,
    controller_name,
    docstring,
    method_name,
    response_arguments,
    snake,
    value_type,
)
from .modules import PythonImports, module_of_file
from .tests import test_file, test_module

LANGUAGE = "python"

CONTAINERS = ("none",)

# Folders that name a layer: the controllers go in a sibling `controllers` package
LAYER = re.compile(r"^(services?|repositor(y|ies)|repos?|daos?|persistence|data|domain|crud)$")

# Words of a module's name that say its layer: `product_service` gives `product`
ROLE = re.compile(r"^(service|services|repository|repositories|repo|dao)$")


def _controllers_folder(file: str | None) -> str:
    """The folder of the controllers package, from the file of a component: `app/services/product.py` gives
    `app/controllers`."""
    if not file:
        return "controllers"
    parts = file.replace("\\", "/").split("/")[:-1]
    if parts and LAYER.match(parts[-1]):
        parts.pop()
    return "/".join([*parts, "controllers"])


def _controller_stem(controller: dict, file: str | None) -> str:
    """The file name of a controller's module: the component's own without its layer, else its resource."""
    own = re.sub(r"\.pyi?$", "", file.replace("\\", "/").split("/")[-1], count=1) if file else ""
    kept = [word for word in words(own) if not ROLE.match(word)]
    if own not in ("", "__init__") and kept:
        return snake(kept)
    return snake(controller["name"][:-1])


def _responses_file(responses: list[dict], module: str, input_: dict, extra: dict[str, str]) -> str:
    """The response dataclasses, one module for every entity the controllers return."""
    imports = PythonImports(module, input_["surface"], extra)
    imports.from_("dataclasses", "dataclass")
    classes = []
    for response in responses:
        entity = response["entity"]
        imports.name(entity["name"])
        variable = snake(words(entity["name"]))
        fields = []
        for pair in response["fields"]:
            field = next(candidate for candidate in entity["fields"] if candidate["name"] == pair["entity"])
            fields.append(f"    {pair['field']}: {value_type(field, imports, imports.module_of(entity['name']))}")
        args, todos = response_arguments(response, variable)
        classes.append(
            [
                "",
                "",
                "@dataclass(frozen=True)",
                f"class {response['name']}:",
                *docstring(
                    f"What the controllers return of {article(entity['name'])}: its values, apart from the entity.",
                    "    ",
                ),
                "",
                *fields,
                "",
                "    @classmethod",
                f'    def from_entity(cls, {variable}: {entity["name"]}) -> "{response["name"]}":',
                *docstring(f"The response of {article(entity['name'])}.", "        "),
                *(f"        {todo}" for todo in todos),
                *construction("cls", args, "        "),
            ]
        )
    text = lines(
        '"""What the controllers return of each entity: its values, apart from the entity."""',
        "",
        imports.lines(),
        classes,
    )
    return f"{text}\n"


ERRORS = '''"""What the controllers raise when the CRUD finds nothing."""


class NotFoundError(Exception):
    """No row has the key a controller was given."""

    def __init__(self, resource: str, key: object) -> None:
        super().__init__(f"No {resource} has the key {key!r}")
        self.resource = resource
        self.key = key
'''


def _own_not_found(input_: dict) -> dict | None:
    """How the CRUD's own `notFound` error is built, by its `__init__`; None when none fits."""
    existing = input_["plan"]["notFound"]["existing"]
    if not existing:
        return None
    name = existing["name"]
    init = next((method for method in existing["methods"] if method["constructor"]), None)
    count = (
        sum(1 for parameter in init["parameters"] if "default" not in parameter and not parameter["variadic"])
        if init
        else 0
    )
    if count == 2:
        return {"name": name, "create": lambda resource, key: f'{name}("{resource}", {key})'}
    if count == 1 or not init:
        return {"name": name, "create": lambda resource, key: f'{name}(f"No {resource} has the key {{{key}!r}}")'}
    return None


def _layout(input_: dict) -> tuple[str, str, object]:
    """Where the controllers package goes and how its modules are named, shared by the files and the contract."""

    def file_of(controller: dict) -> str | None:
        location = input_["surface"]["locations"].get(controller["component"]["name"])
        return location.get("file") if location else None

    controllers = input_["plan"]["controllers"]
    folder = _controllers_folder(file_of(controllers[0]) if controllers else None)
    package_module = module_of_file(f"{folder}/__init__.py")

    def module_of(controller: dict) -> str:
        return f"{package_module}.{_controller_stem(controller, file_of(controller))}"

    return folder, package_module, module_of


def naming(input_: dict) -> dict:
    _, package_module, module_of = _layout(input_)
    own = _own_not_found(input_)
    existing = input_["plan"]["notFound"]["existing"]
    location = input_["surface"]["locations"].get(existing["name"]) if existing else None
    if own and existing:
        not_found = {
            "name": existing["name"],
            "module": module_of_file(location["file"]) if location and location.get("file") else "",
        }
    else:
        not_found = {"name": "NotFoundError", "module": f"{package_module}.errors"}
    return {
        "controller": lambda controller: {"name": controller_name(controller), "module": module_of(controller)},
        "method": method_name,
        "notFound": not_found,
        "responsesModule": f"{package_module}.responses",
    }


def needs(settings: dict) -> list[str]:
    return [
        "pytest (`pytest`), as a development dependency, for the tests. The CRUD is simulated with `unittest.mock`."
    ]


def untested(plan: dict) -> list[dict]:
    return []


def generate(input_: dict) -> list[dict]:
    plan = input_["plan"]
    if not plan["controllers"]:
        return []
    folder, package_module, module_of = _layout(input_)
    own = _own_not_found(input_)
    extra: dict[str, str] = {response["name"]: f"{package_module}.responses" for response in plan["responses"]}
    if not own:
        extra["NotFoundError"] = f"{package_module}.errors"
    # The outside objects are imported from where the user's file says, when it says
    objects = input_["objects"]
    objects_module = module_of_file(objects["name"]) if objects and objects.get("name") else None
    if objects_module:
        for type_ in objects["types"]:
            extra[type_["name"]] = objects_module
    project = {
        "input": input_,
        "moduleOf": module_of,
        "extra": extra,
        "notFound": own
        or {"name": "NotFoundError", "create": lambda resource, key: f'NotFoundError("{resource}", {key})'},
    }
    files = [
        {
            "path": f"{folder}/__init__.py",
            "content": '"""The controllers: the entry points of the operations of the CRUD."""\n',
        }
    ]
    for controller in plan["controllers"]:
        files.append(
            {
                "path": f"{folder}/{module_of(controller).split('.')[-1]}.py",
                "content": controller_file(controller, project),
            }
        )
    if plan["responses"]:
        files.append(
            {
                "path": f"{folder}/responses.py",
                "content": _responses_file(plan["responses"], f"{package_module}.responses", input_, extra),
            }
        )
    if not own:
        files.append({"path": f"{folder}/errors.py", "content": ERRORS})
    for controller in plan["controllers"]:
        files.append({"path": f"tests/{test_module(controller)}.py", "content": test_file(controller, project)})
    return files
