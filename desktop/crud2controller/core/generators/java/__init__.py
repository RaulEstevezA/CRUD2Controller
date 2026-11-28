"""The Java generator: the controllers, the response DTOs they return, the `notFound` error when the CRUD has
none, and their tests, in the packages and folders of a Maven or Gradle project (web: core/generators/java/)."""

from __future__ import annotations

import re

from ..text import LINE_WIDTH, lines
from ..texts import article
from .access import build_object, return_object
from .controller import controller_file, controller_name, method_name, response_values
from .tests import test_file
from .types import JavaImports

LANGUAGE = "java"

# The dependency containers it can register the controllers in; `none` first
CONTAINERS = ("none", "spring", "cdi")

# Last words of a package that name a layer: the controllers go in a sibling package
LAYER = re.compile(r"^(services?|repositor(y|ies)|repos?|daos?|persistence|data|domain)$")


def controller_package(module: str) -> str:
    """The package of the controllers of a component: `app.services` gives `app.controllers`."""
    if module == "":
        return ""
    parts = module.split(".")
    last = parts[-1]
    if LAYER.match(last):
        return ".".join([*parts[:-1], "controllers" if last.endswith("s") else "controller"])
    return f"{module}.controller"


def _source_root(input_: dict, kind: str) -> str:
    """The folder of a package's sources: the CRUD's own when its files say where they are."""
    for controller in input_["plan"]["controllers"]:
        location = input_["surface"]["locations"].get(controller["component"]["name"])
        if not location or not location.get("file"):
            continue
        path = location["file"].replace("\\", "/")
        package_path = location["module"].replace(".", "/")
        at = path.rfind("/") + 1 if package_path == "" else path.rfind(f"{package_path}/")
        if at >= 0:
            root = path[:at]
            return root if kind == "main" else re.sub(r"src/main/", "src/test/", root, count=1)
    return f"src/{kind}/java/"


def _path_of(root: str, package_name: str, name: str) -> str:
    folder = "" if package_name == "" else f"{package_name.replace('.', '/')}/"
    return f"{root}{folder}{name}.java"


def _record_header(name: str, components: list[str]) -> list[str]:
    """`public record Name(fields) {`, one field per line when they do not fit in one."""
    line = f"public record {name}({', '.join(components)}) {{"
    if len(line) <= LINE_WIDTH:
        return [line]
    return [
        f"public record {name}(",
        *(
            f"        {component}{',' if index < len(components) - 1 else ''}"
            for index, component in enumerate(components)
        ),
        ") {",
    ]


def _response_file(response: dict, package_name: str, input_: dict) -> str:
    """The response DTO of an entity: a record with its fields and a `from` that reads them."""
    imports = JavaImports(package_name, input_["surface"], input_["objects"])
    entity = response["entity"]
    imports.name(entity["name"])
    fields = [
        next(field for field in entity["fields"] if field["name"] == pair["entity"]) for pair in response["fields"]
    ]
    components = [
        f"{imports.type(field['type']) if field['type'] else field['typeText']} {field['name']}" for field in fields
    ]
    variable = entity["name"][0].lower() + entity["name"][1:]
    record = {**entity, "kind": "record", "name": response["name"], "fields": fields, "methods": []}
    values, todos = response_values(response, fields, variable)
    built = build_object(record, "response", values)
    import_lines = imports.lines()
    header = [
        package_name != "" and f"package {package_name};",
        package_name != "" and "",
        *import_lines,
        len(import_lines) > 0 and "",
    ]
    text = lines(
        header,
        f"/** What the controllers return of {article(entity['name'])}: its values, apart from the entity. */",
        _record_header(response["name"], components),
        f"    /** The response of {article(entity['name'])}. */",
        f"    public static {response['name']} from({entity['name']} {variable}) {{",
        [f"        {todo}" for todo in todos],
        [f"        {line}" for line in return_object(record, "response", built)],
        "    }",
        "}",
    )
    return f"{text}\n"


def _not_found_file(package_name: str) -> str:
    """The `notFound` error written next to the controllers when the CRUD declares none."""
    text = lines(
        package_name != "" and f"package {package_name};",
        package_name != "" and "",
        "/** What a controller raises when the CRUD finds nothing with the key it was given. */",
        "public class NotFoundException extends RuntimeException {",
        "    private final String resource;",
        "    private final Object key;",
        "",
        "    public NotFoundException(String resource, Object key) {",
        '        super("No " + resource + " has the key " + key);',
        "        this.resource = resource;",
        "        this.key = key;",
        "    }",
        "",
        "    /** The kind of row that was looked for. */",
        "    public String getResource() {",
        "        return resource;",
        "    }",
        "",
        "    /** The key it was looked for by. */",
        "    public Object getKey() {",
        "        return key;",
        "    }",
        "}",
    )
    return f"{text}\n"


def _own_not_found(input_: dict) -> dict | None:
    """How the CRUD's own `notFound` error is built, by the constructors it declares; None when none fits."""
    existing = input_["plan"]["notFound"]["existing"]
    if not existing:
        return None
    name = existing["name"]
    location = input_["surface"]["locations"].get(name)
    module = location["module"] if location else ""
    constructors = [method for method in existing["methods"] if method["constructor"] and not method["private"]]
    # A parameter without a type counts as an empty name, as the web version joins them
    shapes = [
        ",".join(parameter["type"]["name"] if parameter["type"] else "" for parameter in constructor["parameters"])
        for constructor in constructors
    ]
    if "String,Object" in shapes:
        return {"name": name, "module": module, "create": lambda resource, key: f'new {name}("{resource}", {key})'}
    if "String" in shapes:
        return {
            "name": name,
            "module": module,
            "create": lambda resource, key: f'new {name}("No {resource} has the key " + {key})',
        }
    if not constructors or "" in shapes:
        return {"name": name, "module": module, "create": lambda resource, key: f"new {name}()"}
    return None


def naming(input_: dict) -> dict:
    """How it names the controllers, their methods and the error, for the contract."""
    controllers = input_["plan"]["controllers"]
    shared = controller_package(controllers[0]["component"]["module"]) if controllers else ""
    own = _own_not_found(input_)
    return {
        "controller": lambda controller: {
            "name": controller_name(controller),
            "module": controller_package(controller["component"]["module"]),
        },
        "method": method_name,
        "notFound": {"name": own["name"], "module": own["module"]}
        if own
        else {"name": "NotFoundException", "module": shared},
        "responsesModule": shared,
    }


def needs(settings: dict) -> list[str]:
    """What the user's project needs to build the controllers and run their tests, one line each (Markdown)."""
    items = [
        "JUnit 5 (`org.junit.jupiter:junit-jupiter`) and Mockito (`org.mockito:mockito-core`), as test dependencies, for the tests.",
        settings["container"] == "spring" and "Spring (`org.springframework:spring-context`), for `@Component`.",
        settings["container"] == "cdi"
        and "Jakarta CDI (`jakarta.enterprise:jakarta.enterprise.cdi-api` and `jakarta.inject:jakarta.inject-api`), for `@ApplicationScoped` and `@Inject`.",
    ]
    return [item for item in items if isinstance(item, str)]


def untested(plan: dict) -> list[dict]:
    """The controllers that get no tests: none, as Mockito's inline mock maker stands in for any class, final ones too."""
    return []


def generate(input_: dict) -> list[dict]:
    """The files to add to the user's project, as `{"path", "content"}`."""
    plan = input_["plan"]
    if not plan["controllers"]:
        return []

    def package_of(controller: dict) -> str:
        return controller_package(controller["component"]["module"])

    shared = package_of(plan["controllers"][0])
    own = _own_not_found(input_)
    not_found = own or {
        "name": "NotFoundException",
        "module": shared,
        "create": lambda resource, key: f'new NotFoundException("{resource}", {key})',
    }
    # The generated error and responses are found by the controllers like any type of the CRUD
    added_names = ([] if own else ["NotFoundException"]) + [response["name"] for response in plan["responses"]]
    added = {name: {"module": shared} for name in added_names}
    surface = {**input_["surface"], "locations": {**input_["surface"]["locations"], **added}}
    full = {"input": {**input_, "surface": surface}, "packageOf": package_of, "notFound": not_found}
    main = _source_root(input_, "main")
    test = _source_root(input_, "test")
    files = [
        {
            "path": _path_of(main, package_of(controller), controller_name(controller)),
            "content": controller_file(controller, full),
        }
        for controller in plan["controllers"]
    ]
    for response in plan["responses"]:
        files.append(
            {
                "path": _path_of(main, shared, response["name"]),
                "content": _response_file(response, shared, full["input"]),
            }
        )
    if not own:
        files.append({"path": _path_of(main, shared, "NotFoundException"), "content": _not_found_file(shared)})
    for controller in plan["controllers"]:
        files.append(
            {
                "path": _path_of(test, package_of(controller), f"{controller_name(controller)}Test"),
                "content": test_file(controller, full),
            }
        )
    return files
