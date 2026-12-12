import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.main import app


@pytest.fixture(autouse=True)
def _no_env_key(monkeypatch):
    # Una WORKFORCE_API_KEY nella shell di chi lancia i test cambierebbe i risultati.
    monkeypatch.delenv("WORKFORCE_API_KEY", raising=False)


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, autoflush=False)

    def override():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override
    # Host ammesso dal TrustedHostMiddleware (quello di default, testserver, no)
    with TestClient(app, base_url="http://localhost") as c:
        yield c
    app.dependency_overrides.clear()
