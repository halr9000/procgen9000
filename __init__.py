"""Top-level package for procgen9000."""

__all__ = [
    "NODE_CLASS_MAPPINGS",
    "NODE_DISPLAY_NAME_MAPPINGS",
    "WEB_DIRECTORY",
]

__author__ = """Hal Rottenberg"""
__email__ = "hal@halr9000.com"
__version__ = "0.0.1"

from .src.procgen9000.nodes import NODE_CLASS_MAPPINGS
from .src.procgen9000.nodes import NODE_DISPLAY_NAME_MAPPINGS

WEB_DIRECTORY = "./web"
