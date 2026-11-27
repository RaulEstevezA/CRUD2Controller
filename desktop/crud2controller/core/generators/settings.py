"""What the user chooses about the generated code (web: core/generators/settings.ts)."""

DEFAULT_SETTINGS = {"container": "none", "response": "dto"}

CONTAINERS = ("none", "spring", "cdi", "aspnet", "nestjs", "laravel", "symfony")


def normalize_settings(value) -> dict:
    """Settings read back from storage, with the defaults for anything missing or unknown."""
    given = value if isinstance(value, dict) else {}
    return {
        "container": given.get("container") if given.get("container") in CONTAINERS else DEFAULT_SETTINGS["container"],
        "response": "entity" if given.get("response") == "entity" else "dto",
    }
