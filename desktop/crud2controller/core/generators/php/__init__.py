"""The PHP generator: a `Controllers` namespace and folder next to the CRUD's layers (PSR-4), with one final class
per controller, the readonly response classes, the `notFound` exception when the CRUD has none, the registration
in Laravel's or Symfony's container when the settings ask for it, and the PHPUnit tests
(web: core/generators/php/)."""

from __future__ import annotations

import re

from ...analysis.words import camel, words
from ..text import lines
from ..texts import article
from .controller import controller_file, controller_name, docblock, method_name, response_values
from .tests import mockable, test_file
from .uses import PhpUses

LANGUAGE = "php"

CONTAINERS = ("none", "laravel", "symfony")

# Last parts of a namespace or folder that name a layer: the controllers go in a sibling one
LAYER = re.compile(r"^(Services?|Repositor(y|ies)|Repos?|Daos?|Persistence|Data|Domain)$")


def controller_namespace(namespace: str) -> str:
    """The namespace of the controllers: `App\\Services` gives `App\\Controllers`, `App\\Service` gives
    `App\\Controller`."""
    if namespace == "":
        return "Controllers"
    parts = namespace.split("\\")
    last = parts[-1]
    if not LAYER.match(last):
        return "\\".join([*parts, "Controllers"])
    return "\\".join([*parts[:-1], "Controllers" if last.endswith("s") else "Controller"])


def _controllers_folder(file: str | None, namespace: str) -> str:
    """The folder of the controllers, from the file of a component."""
    leaf = namespace.split("\\")[-1]
    if not file:
        return f"src/{leaf}"
    parts = file.replace("\\", "/").split("/")[:-1]
    if parts and LAYER.match(parts[-1]):
        parts.pop()
    return "/".join([*parts, leaf])


def _response_file(response: dict, namespace: str, input_: dict) -> str:
    """The response class of an entity, in a file of its own: readonly, built from the entity by `fromEntity`."""
    uses = PhpUses(namespace, input_["surface"], input_["objects"])
    entity = response["entity"]
    uses.name(entity["name"])
    variable = camel(words(entity["name"]))
    parameters = []
    for pair in response["fields"]:
        field = next(candidate for candidate in entity["fields"] if candidate["name"] == pair["entity"])
        uses.type(field["type"])
        # A property the entity may leave empty can be null in the response too
        type_ = "mixed" if field["typeText"] == "" else field["typeText"]
        parameters.append(f"public {type_} ${pair['field']}")
    values, todos = response_values(response, variable)
    args = [f"{pair['field']}: {values.get(pair['field'], 'null')}" for pair in response["fields"]]
    use_lines = uses.lines()
    text = lines(
        "<?php",
        "",
        "declare(strict_types=1);",
        "",
        f"namespace {namespace};",
        "",
        use_lines,
        len(use_lines) > 0 and "",
        docblock(f"What the controllers return of {article(entity['name'])}: its values, apart from the entity.", ""),
        f"final readonly class {response['name']}",
        "{",
        "    public function __construct(",
        [f"        {parameter}," for parameter in parameters],
        "    ) {",
        "    }",
        "",
        docblock(f"The response of {article(entity['name'])}.", "    "),
        f"    public static function fromEntity({entity['name']} ${variable}): self",
        "    {",
        [f"        {todo}" for todo in todos],
        "        return new self(",
        [f"            {arg}," for arg in args],
        "        );",
        "    }",
        "}",
    )
    return f"{text}\n"


def _not_found_file(namespace: str) -> str:
    text = lines(
        "<?php",
        "",
        "declare(strict_types=1);",
        "",
        f"namespace {namespace};",
        "",
        "/** What a controller throws when the CRUD finds nothing with the key it was given. */",
        "final class NotFoundException extends \\RuntimeException",
        "{",
        "    public function __construct(public readonly string $resource, public readonly mixed $key)",
        "    {",
        '        parent::__construct("No {$resource} has the key " . json_encode($key));',
        "    }",
        "}",
    )
    return f"{text}\n"


def _laravel_provider(controllers: list[dict], namespace: str) -> str:
    """Laravel: a service provider that registers the controllers, added to `bootstrap/providers.php`."""
    text = lines(
        "<?php",
        "",
        "declare(strict_types=1);",
        "",
        f"namespace {namespace};",
        "",
        "use Illuminate\\Support\\ServiceProvider;",
        "",
        "/** Registers the controllers in the container: add it to bootstrap/providers.php. */",
        "final class ControllerServiceProvider extends ServiceProvider",
        "{",
        "    public function register(): void",
        "    {",
        [f"        $this->app->scoped({controller_name(controller)}::class);" for controller in controllers],
        "    }",
        "}",
    )
    return f"{text}\n"


def _symfony_services(namespace: str, folder: str) -> str:
    """Symfony: the controllers' namespace autowired, imported from `config/services.yaml`."""
    text = lines(
        "# The controllers, built by the container with what their constructors ask for.",
        "# Import it from config/services.yaml: imports: [{ resource: controllers.yaml }]",
        "services:",
        "    _defaults:",
        "        autowire: true",
        "        autoconfigure: true",
        "        public: true",
        "",
        # A plain YAML key keeps the namespace's backslashes as they are; the path is relative to config/
        f"    {namespace}\\:",
        f"        resource: '../{folder}/'",
    )
    return f"{text}\n"


def _own_not_found(input_: dict) -> dict | None:
    """How the CRUD's own `notFound` exception is built, by its constructor; None when none fits."""
    existing = input_["plan"]["notFound"]["existing"]
    if not existing:
        return None
    name = existing["name"]
    constructor = next((method for method in existing["methods"] if method["constructor"]), None)
    required = sum(1 for parameter in constructor["parameters"] if "default" not in parameter) if constructor else 0
    if required == 2:
        return {"name": name, "create": lambda resource, key: f"new {name}('{resource}', {key})"}
    if required <= 1:
        return {
            "name": name,
            "create": lambda resource, key: f'new {name}("No {resource} has the key " . json_encode({key}))',
        }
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
        "PHPUnit (`phpunit/phpunit`), as a development dependency, with `Tests\\` autoloaded from `tests/`, for the tests.",
        settings["container"] == "laravel" and "Laravel: add `ControllerServiceProvider` to `bootstrap/providers.php`.",
        settings["container"] == "symfony" and "Symfony: import `config/controllers.yaml` from `config/services.yaml`.",
    ]
    return [item for item in items if isinstance(item, str)]


def untested(plan: dict) -> list[dict]:
    return [
        {
            "controller": controller_name(controller),
            "reason": f"{controller['component']['name']} is a final class: PHPUnit cannot stand in for it. An "
            "interface would let the controller be tested.",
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
    folder = _controllers_folder(location.get("file") if location else None, namespace)
    own = _own_not_found(input_)
    added_names = ([] if own else ["NotFoundException"]) + [response["name"] for response in plan["responses"]]
    added = {name: {"module": namespace} for name in added_names}
    full = {**input_, "surface": {**surface, "locations": {**surface["locations"], **added}}}
    project = {
        "input": full,
        "namespaceOf": lambda controller: controller_namespace(controller["component"]["module"]),
        "notFound": own
        or {"name": "NotFoundException", "create": lambda resource, key: f"new NotFoundException('{resource}', {key})"},
    }
    files = [
        {"path": f"{folder}/{controller_name(controller)}.php", "content": controller_file(controller, project)}
        for controller in plan["controllers"]
    ]
    for response in plan["responses"]:
        files.append({"path": f"{folder}/{response['name']}.php", "content": _response_file(response, namespace, full)})
    if not own:
        files.append({"path": f"{folder}/NotFoundException.php", "content": _not_found_file(namespace)})
    container = input_["settings"]["container"]
    if container == "laravel":
        files.append(
            {
                "path": f"{folder}/ControllerServiceProvider.php",
                "content": _laravel_provider(plan["controllers"], namespace),
            }
        )
    if container == "symfony":
        files.append({"path": "config/controllers.yaml", "content": _symfony_services(namespace, folder)})
    # Tests follow the usual autoload-dev of Composer: `Tests\` in tests/
    leaf = namespace.split("\\")[-1]
    for controller in plan["controllers"]:
        if mockable(controller):
            files.append(
                {
                    "path": f"tests/{leaf}/{controller_name(controller)}Test.php",
                    "content": test_file(controller, project, f"Tests\\{leaf}"),
                }
            )
    return files
