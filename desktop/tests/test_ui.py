"""The window, without opening it (QT_QPA_PLATFORM=offscreen): the examples, the design with undo, the settings,
several files read together and saving the project."""

import zipfile

from PySide6.QtWidgets import QCheckBox

from crud2controller.examples import EXAMPLES
from crud2controller.ui.i18n import EN, ES


def test_both_languages_have_the_same_texts():
    assert sorted(vars(EN)) == sorted(vars(ES))


def test_every_example_gives_a_design_and_a_project(window):
    for example in EXAMPLES:
        window.load_example(example["id"])
        session = window.session
        assert session.design is not None, example["id"]
        assert session.files, example["id"]
        # The notes are shown first: they say what was written and what is left
        notes = next(file["content"] for file in session.files if file["path"] == "CONTROLLERS.md")
        assert window.project_pane.code.toPlainText() == notes


def test_an_operation_left_out_is_undone_and_redone(window):
    window.load_example("shop")
    session = window.session
    box = window.design_pane.content.findChildren(QCheckBox)[0]
    operation = session.design["components"][0]["operations"][0]
    assert operation["included"]
    box.setChecked(False)
    assert not session.design["components"][0]["operations"][0]["included"]
    session.undo()
    assert session.design["components"][0]["operations"][0]["included"]
    session.redo()
    assert not session.design["components"][0]["operations"][0]["included"]
    window.design_pane.reset_button.click()
    assert session.design["components"][0]["operations"][0]["included"]


def test_the_container_changes_the_project(window):
    window.load_example("shop")
    session = window.session
    session.set_settings(container="spring")
    controller = next(file["content"] for file in session.files if file["path"].endswith("ProductController.java"))
    assert "@Component" in controller


def test_a_container_the_language_lacks_is_not_offered(window):
    window.load_example("library")
    assert window.session.containers == ("none",)
    assert not window.project_pane.container.isEnabled()


def test_several_files_are_read_together(window, tmp_path):
    entity = tmp_path / "book.py"
    entity.write_text("from dataclasses import dataclass\n\n\n@dataclass\nclass Book:\n    id: int\n    title: str\n")
    repository = tmp_path / "repository.py"
    repository.write_text(
        "from typing import Protocol\n\nfrom book import Book\n\n\nclass BookRepository(Protocol):\n"
        "    def get(self, id: int) -> Book | None: ...\n"
    )
    window.crud_pane.open_paths([str(entity), str(repository)])
    assert window.crud_pane.file_list.count() == 2
    assert window.session.language == "python"
    assert window.session.files


def test_the_project_is_saved_as_a_zip(window, tmp_path):
    window.load_example("shop")
    target = tmp_path / "controllers.zip"
    window.project_pane.save_zip(str(target))
    with zipfile.ZipFile(target) as archive:
        assert len(archive.namelist()) == len(window.session.files)
        assert all(name.startswith("controllers/") for name in archive.namelist())


def test_an_unreadable_input_says_where(window):
    window.crud_pane.set_text('class ProductService {\n    String name = "open\n')
    assert window.crud_pane.status.property("role") == "error"


def test_the_language_changes_every_pane(window):
    window.load_example("shop")
    window._i18n.set_language("es")
    assert window.crud_pane.title.text() == "CRUD"
    assert window.design_pane.title.text() == "Diseño"
    assert window.project_pane.title.text() == "Proyecto"
    assert window.project_pane.zip_button.text().startswith("Guardar .zip")
