"""Local web showcase and interactive workbench for video-remake."""

from .app import create_app
from .catalog import WebContext

__all__ = ["WebContext", "create_app"]
