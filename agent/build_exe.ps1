# Build standalone Windows executable for WorkforceIQ Monitoring Agent
# Prerequisite: pip install pyinstaller
pyinstaller --noconfirm --clean --onefile --windowed --name WorkforceIQAgent --icon assets\workforceiq.ico --add-data "assets;assets" --collect-all customtkinter run_agent.py
