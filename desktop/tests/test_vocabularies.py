"""The vocabularies the desktop core reads are the ones the web version wrote (shared/vocabularies.json)."""

import json
from pathlib import Path

from crud2controller.core.surface.build import VOCABULARIES

from .conftest import SHARED_CASES


def test_vocabularies_are_the_shared_ones():
    shared = json.loads((SHARED_CASES.parent / "vocabularies.json").read_text(encoding="utf-8"))
    assert VOCABULARIES == shared, "copy shared/vocabularies.json to crud2controller/core/surface/"


def test_vocabularies_travel_with_the_package():
    assert (Path(__file__).parents[1] / "crud2controller" / "core" / "surface" / "vocabularies.json").is_file()
