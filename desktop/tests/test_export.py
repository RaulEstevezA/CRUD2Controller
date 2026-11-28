"""The zip of a project: readable by any zip tool, and the same bytes for the same files."""

import io
import zipfile

from crud2controller.core.export.zip import create_zip


def test_zip_holds_the_files():
    files = [
        {"name": "shop-controllers/CONTROLLERS.md", "content": "# Controllers\n"},
        {"name": "shop-controllers/app/ñandú.py", "content": "x = 1\n"},
    ]
    archive = zipfile.ZipFile(io.BytesIO(create_zip(files)))
    assert archive.namelist() == ["shop-controllers/CONTROLLERS.md", "shop-controllers/app/ñandú.py"]
    assert archive.read("shop-controllers/app/ñandú.py").decode() == "x = 1\n"
    assert archive.testzip() is None


def test_zip_does_not_depend_on_when_it_is_made():
    files = [{"name": "a.txt", "content": "a"}]
    assert create_zip(files) == create_zip(files)
