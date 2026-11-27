"""Text helpers shared by the generators (web: core/generators/text.ts)."""

# The longest line the generated code writes before breaking it
LINE_WIDTH = 120


def lines(*items) -> str:
    """Joins the lines that apply with line breaks, at any depth of nesting; False and None do not apply."""
    result: list[str] = []

    def add(item) -> None:
        if isinstance(item, list | tuple):
            for inner in item:
                add(inner)
        elif isinstance(item, str):
            result.append(item)

    for item in items:
        add(item)
    return "\n".join(result)


def wrap(text: str, width: int) -> list[str]:
    """Splits a text into lines of at most `width` characters, at spaces; a longer word keeps its own line."""
    result: list[str] = []
    current = ""
    for word in text.split(" "):
        if current != "" and len(current) + 1 + len(word) > width:
            result.append(current)
            current = word
        else:
            current = word if current == "" else f"{current} {word}"
    if current != "":
        result.append(current)
    return result
