"""The C# generator: a `Controllers` namespace and folder next to the CRUD's layers, with one class per controller,
the response records, the `notFound` exception when the CRUD has none, the registration in ASP.NET Core's
container when the settings ask for it, and the xUnit tests (web: core/generators/csharp/)."""

from __future__ import annotations

import re

from ...analysis.words import camel, words
from ..text import lines
from ..texts import article
from .controller import controller_file, controller_name, method_name, response_values, summary
from .tests import mockable, test_file
from .types import CSharpUsings

LANGUAGE = "csharp"

CONTAINERS = ("none", "aspnet")

# Last parts of a namespace or folder that name a layer: the controllers go in a sibling `Controllers`
LAYER = re.compile(r"^(Services?|Repositor(y|ies)|Repos?|Daos?|Persistence|Data|Domain)$")


def controller_namespace(namespace: str) -> str:
    """The namespace of the controllers: `App.Services` gives `App.Controllers`."""
    if namespace == "":
        return "Controllers"
    parts = namespace.split(".")
    if LAYER.match(parts[-1]):
        parts.pop()
    return ".".join([*parts, "Controllers"])


def _controllers_folder(file: str | None) -> str:
    """The folder of the controllers, from the file of a component: `src/App/Services/X.cs` gives
    `src/App/Controllers`."""
    if not file:
        return "Controllers"
    parts = file.replace("\\", "/").split("/")[:-1]
    if parts and LAYER.match(parts[-1]):
        parts.pop()
    return "/".join([*parts, "Controllers"])


def _tests_folder(folder: str) -> tuple[str, str | None]:
    """The folder of the tests: `tests/App.Tests/Controllers` for a project in `src/App`, as `dotnet new` lays them
    out; and the name of that project."""
    match = re.match(r"^(?:(.*)/)?src/([^/]+)/", f"{folder}/")
    if not match:
        return "tests/Controllers", None
    prefix = f"{match.group(1)}/" if match.group(1) else ""
    return f"{prefix}tests/{match.group(2)}.Tests/Controllers", match.group(2)


def _response_file(response: dict, namespace: str, input_: dict) -> str:
    """The response record of an entity, in a file of its own."""
    usings = CSharpUsings(namespace, input_["surface"], input_["objects"])
    entity = response["entity"]
    usings.name(entity["name"])
    fields = [
        next(field for field in entity["fields"] if field["name"] == pair["entity"]) for pair in response["fields"]
    ]
    parameters = [
        f"{usings.type(field['type']) if field['type'] else field['typeText']} {field['name']}" for field in fields
    ]
    variable = camel(words(entity["name"]))
    values, todos = response_values(response, variable)
    # The record is positional: its constructor takes every field in order
    args = [values.get(pair["field"], "default!") for pair in response["fields"]]
    if len(", ".join(args)) > 80:
        built = "new(\n" + ",\n".join(f"    {arg}" for arg in args) + ")"
    else:
        built = f"new({', '.join(args)})"
    if len(", ".join(parameters)) > 80:
        header = "(\n" + ",\n".join(f"    {parameter}" for parameter in parameters) + ")"
    else:
        header = f"({', '.join(parameters)})"
    using_lines = usings.lines()
    text = lines(
        using_lines,
        len(using_lines) > 0 and "",
        f"namespace {namespace};",
        "",
        summary(f"What the controllers return of {article(entity['name'])}: its values, apart from the entity.", ""),
        f"public sealed record {response['name']}{header}",
        "{",
        summary(f"The response of {article(entity['name'])}.", "    "),
        f"    public static {response['name']} From({entity['name']} {variable})",
        "    {",
        [f"        {todo}" for todo in todos],
        [f"        {line}" for line in f"return {built};".split("\n")],
        "    }",
        "}",
    )
    return f"{text}\n"


def _not_found_file(namespace: str) -> str:
    text = lines(
        f"namespace {namespace};",
        "",
        summary("What a controller throws when the CRUD finds nothing with the key it was given.", ""),
        'public class NotFoundException(string resource, object key) : Exception($"No {resource} has the key {key}")',
        "{",
        summary("The kind of row that was looked for.", "    "),
        "    public string Resource { get; } = resource;",
        "",
        summary("The key it was looked for by.", "    "),
        "    public object Key { get; } = key;",
        "}",
    )
    return f"{text}\n"


def _registration_file(controllers: list[dict], namespace: str) -> str:
    """The registration of the controllers in ASP.NET Core's container, called from `Program.cs`."""
    text = lines(
        "using Microsoft.Extensions.DependencyInjection;",
        "",
        f"namespace {namespace};",
        "",
        summary("Registers the controllers in the dependency container: builder.Services.AddControllerLayer().", ""),
        "public static class ControllerRegistration",
        "{",
        summary("Adds every controller, scoped as the services they call usually are.", "    "),
        "    public static IServiceCollection AddControllerLayer(this IServiceCollection services)",
        "    {",
        [f"        services.AddScoped<{controller_name(controller)}>();" for controller in controllers],
        "        return services;",
        "    }",
        "}",
    )
    return f"{text}\n"


def _own_not_found(input_: dict) -> dict | None:
    """How the CRUD's own `notFound` exception is built, by its constructors; None when none fits."""
    existing = input_["plan"]["notFound"]["existing"]
    if not existing:
        return None
    name = existing["name"]
    constructors = [method for method in existing["methods"] if method["constructor"] and not method["private"]]
    shapes = [
        ",".join(parameter["type"]["name"] if parameter["type"] else "" for parameter in constructor["parameters"])
        for constructor in constructors
    ]
    if "string,object" in shapes:
        return {"name": name, "create": lambda resource, key: f'new {name}("{resource}", {key})'}
    if "string" in shapes:
        return {"name": name, "create": lambda resource, key: f'new {name}($"No {resource} has the key {{{key}}}")'}
    if not constructors or "" in shapes:
        return {"name": name, "create": lambda resource, key: f"new {name}()"}
    return None


def naming(input_: dict) -> dict:
    controllers = input_["plan"]["controllers"]
    shared = controller_namespace(controllers[0]["component"]["module"]) if controllers else "Controllers"
    own = _own_not_found(input_)
    existing = input_["plan"]["notFound"]["existing"]
    if own and existing:
        location = input_["surface"]["locations"].get(existing["name"])
        not_found = {"name": existing["name"], "module": location["module"] if location else ""}
    else:
        not_found = {"name": "NotFoundException", "module": shared}
    return {
        "controller": lambda controller: {
            "name": controller_name(controller),
            "module": controller_namespace(controller["component"]["module"]),
        },
        "method": method_name,
        "notFound": not_found,
        "responsesModule": shared,
    }


def needs(settings: dict) -> list[str]:
    items = [
        "xUnit (`xunit.v3`) and NSubstitute (`NSubstitute`) in the test project, for the tests. The project uses the implicit usings of the SDK.",
        settings["container"] == "aspnet"
        and "`Microsoft.Extensions.DependencyInjection.Abstractions`, for `ControllerRegistration`; call `builder.Services.AddControllerLayer()` in `Program.cs`.",
    ]
    return [item for item in items if isinstance(item, str)]


def untested(plan: dict) -> list[dict]:
    return [
        {
            "controller": controller_name(controller),
            "reason": f"{controller['component']['name']} is a class whose methods are not virtual: NSubstitute cannot "
            f"stand in for it. An interface (I{controller['component']['name']}) would let the controller be tested.",
        }
        for controller in plan["controllers"]
        if not mockable(controller)
    ]


def generate(input_: dict) -> list[dict]:
    plan, surface = input_["plan"], input_["surface"]
    if not plan["controllers"]:
        return []
    first = plan["controllers"][0]
    namespace = controller_namespace(first["component"]["module"])
    location = surface["locations"].get(first["component"]["name"])
    folder = _controllers_folder(location.get("file") if location else None)
    own = _own_not_found(input_)
    # The generated types are found by the controllers like any type of the CRUD
    added_names = ([] if own else ["NotFoundException"]) + [response["name"] for response in plan["responses"]]
    added = {name: {"module": namespace} for name in added_names}
    full = {**input_, "surface": {**surface, "locations": {**surface["locations"], **added}}}
    project = {
        "input": full,
        "namespaceOf": lambda controller: controller_namespace(controller["component"]["module"]),
        "notFound": own
        or {"name": "NotFoundException", "create": lambda resource, key: f'new NotFoundException("{resource}", {key})'},
    }
    files = [
        {"path": f"{folder}/{controller_name(controller)}.cs", "content": controller_file(controller, project)}
        for controller in plan["controllers"]
    ]
    for response in plan["responses"]:
        files.append({"path": f"{folder}/{response['name']}.cs", "content": _response_file(response, namespace, full)})
    if not own:
        files.append({"path": f"{folder}/NotFoundException.cs", "content": _not_found_file(namespace)})
    if input_["settings"]["container"] == "aspnet":
        files.append(
            {
                "path": f"{folder}/ControllerRegistration.cs",
                "content": _registration_file(plan["controllers"], namespace),
            }
        )
    tests_path, tests_project = _tests_folder(folder)
    test_namespace = f"{tests_project if tests_project is not None else namespace.split('.')[0]}.Tests.Controllers"
    for controller in plan["controllers"]:
        if mockable(controller):
            files.append(
                {
                    "path": f"{tests_path}/{controller_name(controller)}Tests.cs",
                    "content": test_file(controller, project, test_namespace),
                }
            )
    return files
