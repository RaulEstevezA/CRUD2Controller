"""The English texts every generator writes in the code (web: core/generators/texts.ts)."""

import re

from ..analysis.words import singular, words


def resource_text(controller: dict) -> str:
    """A resource name in words for a sentence: `OrderLine` gives `order line`."""
    name = controller["resource"]["name"] if controller["resource"] else controller["component"]["name"]
    return " ".join(words(name))


def article(text: str) -> str:
    """A noun with its article: `a product`, `an order`."""
    return f"{'an' if re.match(r'^[aeiou]', text, re.I) else 'a'} {text}"


def plural(text: str) -> str:
    if re.search(r"[^aeiou]y$", text):
        return f"{text[:-1]}ies"
    if re.search(r"(s|sh|ch|x|z)$", text):
        return f"{text}es"
    return f"{text}s"


def _by_text(method: dict) -> str:
    by = method["by"] if method["by"] else [parameter["name"] for parameter in method["call"]["parameters"]]
    return " and ".join(" ".join(words(field)) for field in by)


def _other(method: dict) -> str:
    return " ".join(singular(word) for word in words(method["call"]["name"])[1:])


def describe_method(controller: dict, method: dict, not_found: str) -> str:
    """What a controller method does, in one sentence, without the call it makes."""
    one = resource_text(controller)
    many = plural(one)
    missing = f"; {not_found} when there is none" if method["notFound"] else ""
    kind = method["kind"]
    if kind == "create":
        return f"Creates {article(one)}."
    if kind == "get":
        return f"The {one} with this key{missing}."
    if kind == "find":
        return f"The {one} with this {_by_text(method)}{missing}."
    if kind == "list":
        return f"The {many} with this {_by_text(method)}." if method["by"] else f"The {many}."
    if kind == "listByParent":
        return f"The {many} with this {_by_text(method)}."
    if kind == "update":
        return f"Changes {article(one)}."
    if kind == "delete":
        return f"Deletes {article(one)}."
    if kind == "link":
        return f"Links {article(one)} to {article(_other(method))}."
    if kind == "unlink":
        return f"Removes the link between {article(one)} and {article(_other(method))}."
    if method["pending"]:
        return "Passed on as it is: what it does waits for review."
    return f"An operation of its own of the {one}."


def todo_text(todo: dict, method: dict) -> str:
    """The text of a `TODO`, without the comment marker."""
    code = todo["code"]
    if code == "pending":
        return (
            f"TODO: confirm what {method['call']['name']} does in CRUD2Controller's design: it reads as "
            f"{todo['proposed']} ({todo['state']}). Until then the call is passed on as it is."
        )
    if code == "noService":
        return "TODO: there is no service: the checks and the transaction of this write belong in one."
    if code == "inputField":
        return f"TODO: {todo['field']} gets no value: the request has no field for it."
    return f"TODO: {todo['field']} gets no value: the entity has no field for it."
