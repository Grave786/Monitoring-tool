# Development Guide

## Prerequisites
- Node.js 20+ and npm 10+
- Python 3.12+ (Python 3.13 tested)
- MongoDB Community Server (Running on localhost:27017)

## Directory Structure
```text
.
├── backend/          # Node.js + Express + TypeScript API
├── frontend/         # React + Vite + Tailwind CSS Admin UI
├── agent/            # Python Windows Monitoring Agent
├── docs/             # Technical specifications & requirement tracking
```

## Setup Instructions

### 1. Backend Setup
```bash
cd backend
npm install
cp .env.example .env
npm run build
npm run dev
```

### 2. Frontend Setup
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

### 3. Python Agent Setup
```bash
cd agent
py -3.13 -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python -m src.main
```
