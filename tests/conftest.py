import os
import sys
import tempfile
from pathlib import Path

# Isolated database per test session, set before the app is imported.
_tmp = tempfile.mkdtemp(prefix="twiggy-test-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["JWT_SECRET"] = "test-secret-that-is-long-enough-for-hs256-0123456789"
os.environ["OPENROUTER_API_KEY"] = ""
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:  # runs lifespan: creates tables, seeds the catalogue and demo user
        yield c


@pytest.fixture
def make_user(client):
    def _make(**profile):
        body = {"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": 500, **profile}
        r = client.post("/api/eval/token", json=body)
        assert r.status_code == 200, r.text
        tok = r.json()["token"]
        return {"Authorization": f"Bearer {tok}"}, tok

    return _make
