"""The built-in examples are read and give controllers, as the web version's examples test checks."""

from crud2controller.core.design.design import NO_EDITS
from crud2controller.examples import EXAMPLES
from crud2controller.pipeline import generate


def test_every_example_gives_controllers():
    for example in EXAMPLES:
        input_ = {"text": example["text"], "language": example["language"], "objects": example.get("objects", "")}
        result = generate(input_, NO_EDITS, {"container": "none", "response": "dto"})
        assert any(file["path"] == "CONTROLLERS.md" for file in result["files"]), example["id"]
