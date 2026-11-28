"""The Python controller of a plan: a class that receives its service (or repository) in `__init__`, with one
method per planned method. Each one passes the call on, awaiting it when the CRUD is asynchronous, and only
converts what the plan says: a request into the entity, a `None` into `NotFoundError`, an entity into its response
(web: core/generators/python/controller.ts).

A project is `{"input", "moduleOf": fn(controller) -> str, "extra": {name: module},
"notFound": {"name", "create": fn(resource, key) -> str}}`."""

from __future__ import annotations

import re

from ...analysis.words import words
from ..plan import pascal
from ..text import LINE_WIDTH, lines, wrap
from ..texts import article, describe_method, todo_text
from .modules import PythonImports


def _simple(name: str) -> str:
    return name.split(".")[-1]


def snake(items: list[str]) -> str:
    """snake_case of some words."""
    return "_".join(items)


def controller_name(controller: dict) -> str:
    return pascal(controller["name"])


def dependency_name(controller: dict) -> str:
    """The attribute that holds the component: `_product_service`."""
    return f"_{snake(controller['dependency'])}"


def dependency_parameter(controller: dict) -> str:
    """The parameter of `__init__` that receives it: `product_service`."""
    return snake(controller["dependency"])


def method_name(method: dict) -> str:
    return snake(method["name"])


def docstring(text: str, indent: str) -> list[str]:
    """A docstring: on one line when it fits, else wrapped."""
    single = f'{indent}"""{text}"""'
    if len(single) <= LINE_WIDTH:
        return [single]
    wrapped = wrap(text, LINE_WIDTH - len(indent) - 3)
    return [f'{indent}"""{wrapped[0]}', *(indent + line for line in wrapped[1:]), f'{indent}"""']


def _annotation(type_: dict | None, text: str, imports: PythonImports, scope: str | None = None) -> str:
    """An annotation as written in the CRUD, with what it needs imported."""
    imports.type(type_, scope)
    return text


def value_type(field: dict, imports: PythonImports, scope: str | None = None) -> str:
    """The type of an entity's field as the response declares it: `Mapped[int]` gives `int`."""
    type_ = field["type"]
    text = field["typeText"]
    if type_ and _simple(type_["name"]) == "Mapped" and type_["args"]:
        text = re.sub(r"\]$", "", re.sub(r"^[\w.]*Mapped\[", "", text, count=1), count=1)
        type_ = type_["args"][0]
    if not type_ or text == "":
        imports.from_("typing", "Any")
        return "Any"
    imports.type(type_, scope)
    return text


def readable(field: dict) -> bool:
    """Whether a field of an object can be read from outside: not `_private`."""
    return not field["name"].startswith("_")


def _mapper_call(conversion: dict, value: str, imports: PythonImports) -> str:
    call = conversion["call"]
    if call["kind"] == "function":
        return f"{imports.name(call['name'])}({value})"
    return f"{imports.name(call['owner'])}.{call['name']}({value})"


def _convert(response: dict, value: str, imports: PythonImports) -> str:
    """The expression that turns an entity into its response: `ProductResponse.from_entity(product)`."""
    if response["mapper"]:
        return _mapper_call(response["mapper"], value, imports)
    if response["generated"]:
        return f"{response['name']}.from_entity({value})"
    return f"_to_{snake(words(response['name']))}({value})"


def _page_items(type_: dict, project: dict) -> bool:
    """Whether a page type of the CRUD is a dataclass with its rows in `items`, which `replace` can change."""
    name = _simple(type_["name"])
    declared = next(
        (candidate for candidate in project["input"]["surface"]["types"] if candidate["name"] == name), None
    )
    return (
        declared is not None
        and any(_simple(annotation["name"]) == "dataclass" for annotation in declared["annotations"])
        and any(field["name"] == "items" for field in declared["fields"])
    )


def _body(controller: dict, method: dict, project: dict, imports: PythonImports) -> tuple[str | None, list[str]]:
    """The return annotation and the statements of one method."""
    call, result, input_, output = method["call"], method["result"], method["input"], method["output"]
    args = []
    for index, parameter in enumerate(call["parameters"]):
        if input_ and index == input_["parameter"]:
            args.append(
                _mapper_call(input_["mapper"], "request", imports)
                if input_["mapper"]
                else f"_to_{snake(words(input_['entity']['name']))}(request)"
            )
        else:
            args.append(f"*{parameter['name']}" if parameter["variadic"] else parameter["name"])
    awaited = "await " if call["async"] else ""
    invocation = f"{awaited}self.{dependency_name(controller)}.{call['name']}({', '.join(args)})"
    scope = imports.module_of(controller["component"]["name"])
    declared = _annotation(call["returns"], call["returnsText"], imports, scope) if call["returns"] else None
    if result["shape"] == "none":
        return declared if declared is not None else "None", [invocation]
    response = output["object"] if output["kind"] == "object" else None
    if response and not response["generated"]:
        imports.name(response["name"])
    if response and response["generated"]:
        imports.from_(project["extra"][response["name"]], response["name"])
    if method["notFound"]:
        imports.name(project["notFound"]["name"])
        names = [parameter["name"] for parameter in call["parameters"]]
        key = names[0] if len(names) == 1 else f"({', '.join(names)})"
        item = None
        if result["item"]:
            text = re.sub(r"\s*\|\s*None$", "", call["returnsText"], count=1)
            text = re.sub(r"^Optional\[(.*)\]$", r"\1", text, count=1)
            item = _annotation(result["item"], text, imports, scope)
        resource = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
        return response["name"] if response else item, [
            "found = " + invocation,
            "if found is None:",
            f"    raise {project['notFound']['create'](resource, key)}",
            f"return {_convert(response, 'found', imports) if response else 'found'}",
        ]
    if not response or not call["returns"]:
        return declared, [f"return {invocation}"]
    shape = result["shape"]
    if shape == "one":
        return response["name"], [f"return {_convert(response, invocation, imports)}"]
    if shape == "optional":
        return f"{response['name']} | None", [
            f"found = {invocation}",
            f"return None if found is None else {_convert(response, 'found', imports)}",
        ]
    if shape == "many":
        return f"list[{response['name']}]", [f"return [{_convert(response, 'item', imports)} for item in {invocation}]"]
    page = _simple(call["returns"]["name"])
    if _page_items(call["returns"], project):
        imports.from_("dataclasses", "replace")
        return f"{page}[{response['name']}]", [
            f"page = {invocation}",
            f"return replace(page, items=[{_convert(response, 'item', imports)} for item in page.items])",
        ]
    return declared, [
        f"# TODO: the rows are returned as entities: {page} cannot be rebuilt with {response['name']}.",
        f"return {invocation}",
    ]


def _method_text(controller: dict, method: dict, project: dict, imports: PythonImports) -> list[str]:
    """One method of the controller."""
    parameters = []
    for index, parameter in enumerate(method["call"]["parameters"]):
        if method["input"] and index == method["input"]["parameter"]:
            parameters.append(f"request: {imports.name(method['input']['object']['name'])}")
            continue
        scope = imports.module_of(controller["component"]["name"])
        type_ = (
            f": {_annotation(parameter['type'], parameter['typeText'], imports, scope)}" if parameter["type"] else ""
        )
        value = ""
        if "default" in parameter:
            value = f" = {parameter['default']}" if type_ else f"={parameter['default']}"
        parameters.append(f"{'*' if parameter['variadic'] else ''}{parameter['name']}{type_}{value}")
    returns, statements = _body(controller, method, project, imports)
    todos = [f"# {todo_text(todo, method)}" for todo in method["todos"] if todo["code"] in ("pending", "noService")]
    prefix = "async " if method["call"]["async"] else ""
    arrow = f" -> {returns}" if returns else ""
    signature = f"    {prefix}def {method_name(method)}({', '.join(['self', *parameters])}){arrow}:"
    description = describe_method(controller, method, project["notFound"]["name"])
    return [
        "",
        signature,
        *docstring(f"{description} Calls {controller['component']['name']}.{method['call']['name']}.", "        "),
        *(f"        {todo}" for todo in todos),
        *(f"        {statement}" for statement in statements),
    ]


def keyword_arguments(fields: list[dict], missing: str) -> tuple[list[str], list[str]]:
    """The keyword arguments that build an object from values, with a `TODO` for each field without one. A field
    without a value is left out (`omit`), so an entity keeps its default, or gets `None` (`none`), as a response
    must be built with every field."""
    args = [
        f"{field['name']}={field['value'] if field['value'] is not None else 'None'}"
        for field in fields
        if field["value"] is not None or missing == "none"
    ]
    todos = [f"# {field['todo']}" for field in fields if field["value"] is None]
    return args, todos


def construction(type_: str, args: list[str], indent: str) -> list[str]:
    """`return Type(a=..., b=...)`, one argument per line when they do not fit in one."""
    line = f"{indent}return {type_}({', '.join(args)})"
    if len(line) <= LINE_WIDTH or len(args) < 2:
        return [line]
    return [f"{indent}return {type_}(", *(f"{indent}    {arg}," for arg in args), f"{indent})"]


def _entity_helper_text(input_: dict, imports: PythonImports) -> list[str]:
    """The function that builds the entity from a request."""
    entity, object_ = input_["entity"], input_["object"]
    imports.name(entity["name"])
    imports.name(object_["name"])
    fields = []
    for pair in input_["fields"]:
        source = (
            None
            if pair["field"] is None
            else next(field for field in object_["fields"] if field["name"] == pair["field"])
        )
        fields.append(
            {
                "name": pair["entity"],
                "value": f"request.{source['name']}" if source and readable(source) else None,
                "todo": f"TODO: {pair['entity']} gets no value: {object_['name']} has no field for it.",
            }
        )
    args, todos = keyword_arguments(fields, "omit")
    return [
        "",
        "",
        f"def _to_{snake(words(entity['name']))}(request: {object_['name']}) -> {entity['name']}:",
        *docstring(f"The {entity['name']} {article(object_['name'])} describes.", "    "),
        *(f"    {todo}" for todo in todos),
        *construction(entity["name"], args, "    "),
    ]


def response_arguments(response: dict, variable: str) -> tuple[list[str], list[str]]:
    """The keyword arguments of a response read from the entity in `variable`."""
    entity = response["entity"]
    fields = []
    for pair in response["fields"]:
        source = (
            None
            if pair["entity"] is None
            else next(field for field in entity["fields"] if field["name"] == pair["entity"])
        )
        fields.append(
            {
                "name": pair["field"],
                "value": f"{variable}.{source['name']}" if source and readable(source) else None,
                "todo": f"TODO: {pair['field']} gets no value: {entity['name']} has no field for it.",
            }
        )
    return keyword_arguments(fields, "none")


def _response_helper_text(response: dict, imports: PythonImports) -> list[str]:
    """The function that builds a response object the user gave from the entity."""
    entity = response["entity"]
    imports.name(entity["name"])
    variable = snake(words(entity["name"]))
    args, todos = response_arguments(response, variable)
    return [
        "",
        "",
        f"def _to_{snake(words(response['name']))}({variable}: {entity['name']}) -> {response['name']}:",
        *docstring(f"The {response['name']} of {article(entity['name'])}.", "    "),
        *(f"    {todo}" for todo in todos),
        *construction(response["name"], args, "    "),
    ]


def controller_file(controller: dict, project: dict) -> str:
    """The source of a controller module."""
    module = project["moduleOf"](controller)
    imports = PythonImports(module, project["input"]["surface"], project["extra"])
    name = controller_name(controller)
    component = imports.name(controller["component"]["name"])
    methods = [_method_text(controller, method, project, imports) for method in controller["methods"]]
    # A conversion of Mapper's code takes the place of a helper
    inputs: dict[str, dict] = {}
    for method in controller["methods"]:
        if method["input"] and not method["input"]["mapper"]:
            inputs[method["input"]["object"]["name"]] = method["input"]
    responses: dict[str, dict] = {}
    for method in controller["methods"]:
        output = method["output"]
        if output["kind"] == "object" and not output["object"]["generated"] and not output["object"]["mapper"]:
            responses[output["object"]["name"]] = output["object"]
    helpers = [_entity_helper_text(input_, imports) for input_ in inputs.values()] + [
        _response_helper_text(response, imports) for response in responses.values()
    ]
    role = f"{component}, as there is no service for it," if controller["onlyRepository"] else component
    subject = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
    import_lines = imports.lines()
    text = lines(
        f'"""Controller of {subject}: the entry point of its operations."""',
        "",
        # A method named `list` would hide the builtin in the annotations after it: they are not evaluated
        "from __future__ import annotations",
        "",
        import_lines,
        len(import_lines) > 0 and "",
        "",
        f"class {name}:",
        docstring(
            f"Takes what the caller gives, calls {role} and returns its result. It has nothing of HTTP: the endpoints "
            "go on top of it.",
            "    ",
        ),
        "",
        f"    def __init__(self, {dependency_parameter(controller)}: {component}) -> None:",
        f"        self.{dependency_name(controller)} = {dependency_parameter(controller)}",
        methods,
        helpers,
    )
    return f"{text}\n"


def public_fields(type_: dict) -> list[dict]:
    """Fields of a type that a response or a test builds it with, without the private ones."""
    return [field for field in type_["fields"] if not field["static"] and readable(field)]
