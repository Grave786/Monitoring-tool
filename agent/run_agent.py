#!/usr/bin/env python
import os
import sys

# Ensure agent root is on sys.path when launched from source outside agent/
if not getattr(sys, "frozen", False):
    agent_dir = os.path.dirname(os.path.abspath(__file__))
    if agent_dir not in sys.path:
        sys.path.insert(0, agent_dir)

from src.main import main

if __name__ == "__main__":
    sys.exit(main())
